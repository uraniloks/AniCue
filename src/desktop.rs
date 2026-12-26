//! Native frame with a trusted editor, a player and a separate AniDB tab.
//! WebView callbacks enqueue data. COM and window operations stay on the STA.
use crate::{data, net, shield::Shield};
use serde_json::{json, Value};
use std::{
    cell::{Cell, RefCell},
    fs,
    os::windows::fs::OpenOptionsExt,
    path::{Path, PathBuf},
    ptr::null_mut,
    sync::{mpsc, Arc, Mutex},
    thread,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::{
    core::{w, Interface, BOOL, HSTRING, PCWSTR, PWSTR},
    Win32::{
        Foundation::*,
        Graphics::{
            Dwm::*,
            Gdi::{
                CreateSolidBrush, GetMonitorInfoW, MonitorFromRect, MONITORINFO,
                MONITOR_DEFAULTTONEAREST,
            },
        },
        System::{Com::*, LibraryLoader::GetModuleHandleW},
        UI::{HiDpi::*, Input::KeyboardAndMouse::ReleaseCapture, WindowsAndMessaging::*},
    },
};
type R<T> = std::result::Result<T, Box<dyn std::error::Error>>;
const WAKE: u32 = WM_APP + 10;
const LAYOUT: u32 = WM_APP + 11;
const QUIT: u32 = WM_APP + 12;
const MOVED: u32 = WM_APP + 13;

// Windows dispatches messages in its own loop during a border drag or caption move.
// Keep a snapshot of the controllers on their STA, without borrowing App reentrantly.
thread_local! {
    static LIVE: RefCell<Option<FrameLayout>> = const { RefCell::new(None) };
    static SIZING: Cell<bool> = const { Cell::new(false) };
}
#[derive(Clone)]
struct FrameLayout {
    hwnd: HWND,
    child: HWND,
    shell: ICoreWebView2Controller,
    browsers: [Option<ICoreWebView2Controller>; 2],
    active: usize,
    full: bool,
    rect: RECT,
}
fn viewport(v: &Value) -> RECT {
    let coord = |k: &str| v[k].as_i64().unwrap_or_default().clamp(0, 32000) as i32;
    RECT {
        left: coord("x"),
        top: coord("y"),
        right: coord("r"),
        bottom: coord("b"),
    }
}
unsafe fn resize_now(h: HWND) {
    let snapshot = LIVE.with(|state| state.borrow().clone());
    if let Some(frame) = snapshot.filter(|f| f.hwnd == h) {
        let _ = frame.apply();
    }
}

#[derive(Clone)]
struct Ui {
    hwnd: usize,
    tx: mpsc::Sender<Value>,
}
impl Ui {
    fn event(&self, v: Value) {
        if self.tx.send(v).is_ok() {
            unsafe {
                let _ = PostMessageW(Some(HWND(self.hwnd as _)), WAKE, WPARAM(0), LPARAM(0));
            }
        }
    }
    fn reply(&self, id: &Value, result: Value) {
        self.event(json!({"event":"reply","id":id,"data":result}))
    }
}
// Reuse images already delivered to the AniDB tab, even if a separate CDN request fails.
unsafe fn observe_portraits(
    view: &ICoreWebView2,
    ui: Ui,
    root: PathBuf,
) -> windows::core::Result<()> {
    let view = view.cast::<ICoreWebView2_2>()?;
    let (tx, rx) = mpsc::sync_channel::<(String, Vec<u8>)>(24);
    thread::spawn(move || {
        for (url, bytes) in rx {
            if net::cache_page_image(&root, &url, &bytes) {
                ui.event(json!({"event":"portraitCached","url":url}));
            }
        }
    });
    let mut token = 0;
    view.add_WebResourceResponseReceived(
        &WebResourceResponseReceivedEventHandler::create(Box::new(move |_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut raw = PWSTR(null_mut());
            args.Request()?.Uri(&mut raw)?;
            let Some(url) = net::page_image_url(&take_pwstr(raw)) else {
                return Ok(());
            };
            let response = args.Response()?;
            let mut code = 0;
            response.StatusCode(&mut code)?;
            if code != 200 {
                return Ok(());
            }
            let tx = tx.clone();
            response.GetContent(&WebResourceResponseViewGetContentCompletedHandler::create(
                Box::new(move |status, stream| {
                    let (Ok(()), Some(stream)) = (status, stream) else {
                        return Ok(());
                    };
                    let mut data = Vec::new();
                    let mut buf = [0u8; 16384];
                    loop {
                        let mut n = 0;
                        stream
                            .Read(buf.as_mut_ptr().cast(), buf.len() as u32, Some(&mut n))
                            .ok()?;
                        if n == 0 {
                            break;
                        }
                        if data.len() + n as usize > 3 * 1024 * 1024 {
                            return Ok(());
                        }
                        data.extend_from_slice(&buf[..n as usize]);
                    }
                    let _ = tx.try_send((url, data));
                    Ok(())
                }),
            ))
        })),
        &mut token,
    )
}

// Only the resize grip is outside the editor when restored. The header belongs
// to the same webview as the tabs so no light system caption can be drawn.
unsafe fn grip(h: HWND) -> i32 {
    if IsZoomed(h).as_bool() {
        0
    } else {
        (5 * GetDpiForWindow(h).max(96) as i32 + 48) / 96
    }
}
unsafe fn hits(h: HWND, l: LPARAM) -> u32 {
    let edge = grip(h);
    let mut r = RECT::default();
    if edge == 0 || GetWindowRect(h, &mut r).is_err() {
        return HTCLIENT;
    }
    let x = l.0 as i16 as i32;
    let y = (l.0 >> 16) as i16 as i32;
    match (
        x < r.left + edge,
        x >= r.right - edge,
        y < r.top + edge,
        y >= r.bottom - edge,
    ) {
        (true, _, true, _) => HTTOPLEFT,
        (_, true, true, _) => HTTOPRIGHT,
        (true, _, _, true) => HTBOTTOMLEFT,
        (_, true, _, true) => HTBOTTOMRIGHT,
        (true, _, _, _) => HTLEFT,
        (_, true, _, _) => HTRIGHT,
        (_, _, true, _) => HTTOP,
        (_, _, _, true) => HTBOTTOM,
        _ => HTCLIENT,
    }
}
unsafe extern "system" fn proc(h: HWND, msg: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    let post = |m| {
        let _ = PostMessageW(Some(h), m, WPARAM(0), LPARAM(0));
    };
    match msg {
        WM_NCCALCSIZE => {
            // The first field of NCCALCSIZE_PARAMS is the proposed client RECT.
            if l.0 != 0 && IsZoomed(h).as_bool() && !IsIconic(h).as_bool() {
                let r = &mut *(l.0 as *mut RECT);
                let mut m = MONITORINFO {
                    cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                    ..Default::default()
                };
                if GetMonitorInfoW(MonitorFromRect(r, MONITOR_DEFAULTTONEAREST), &mut m).as_bool() {
                    r.left = r.left.max(m.rcWork.left);
                    r.top = r.top.max(m.rcWork.top);
                    r.right = r.right.min(m.rcWork.right);
                    r.bottom = r.bottom.min(m.rcWork.bottom);
                }
            }
            return LRESULT(0);
        }
        WM_NCHITTEST => return LRESULT(hits(h, l) as isize),
        WM_NCACTIVATE => return DefWindowProcW(h, msg, w, LPARAM(-1)),
        WM_ENTERSIZEMOVE => SIZING.set(true),
        WM_EXITSIZEMOVE => {
            SIZING.set(false);
            resize_now(h);
            // The modal loop may also have consumed notifications from background workers.
            post(WAKE);
            post(LAYOUT);
            post(MOVED);
        }
        WM_SIZE => {
            if w.0 != SIZE_MINIMIZED as usize {
                resize_now(h);
                if !SIZING.get() {
                    post(LAYOUT)
                }
            }
        }
        LAYOUT => resize_now(h),
        WM_MOVE if !SIZING.get() => post(MOVED),
        WM_DPICHANGED => {
            let r = &*(l.0 as *const RECT);
            let _ = SetWindowPos(
                h,
                None,
                r.left,
                r.top,
                r.right - r.left,
                r.bottom - r.top,
                SWP_NOZORDER | SWP_NOACTIVATE,
            );
            post(LAYOUT)
        }
        WM_GETMINMAXINFO => {
            let min = &mut *(l.0 as *mut MINMAXINFO);
            let dpi = GetDpiForWindow(h).max(96) as i32;
            let mut monitor = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if GetMonitorInfoW(
                windows::Win32::Graphics::Gdi::MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST),
                &mut monitor,
            )
            .as_bool()
            {
                let work = monitor.rcWork;
                min.ptMaxPosition = POINT {
                    x: work.left - monitor.rcMonitor.left,
                    y: work.top - monitor.rcMonitor.top,
                };
                min.ptMaxSize = POINT {
                    x: work.right - work.left,
                    y: work.bottom - work.top,
                };
            }
            // Reserve the non-client drag strips outside the 500 x 410 editor.
            let border = 2 * ((5 * dpi + 48) / 96);
            min.ptMinTrackSize = POINT {
                x: (500 * dpi + 95) / 96 + border,
                y: (410 * dpi + 95) / 96 + border,
            };
        }
        WM_CLOSE => post(QUIT),
        WM_DESTROY => PostQuitMessage(0),
        _ => return DefWindowProcW(h, msg, w, l),
    }
    LRESULT(0)
}
unsafe fn frame() -> R<(HWND, HWND)> {
    let module = HINSTANCE(GetModuleHandleW(None)?.0);
    let class = WNDCLASSW {
        lpfnWndProc: Some(proc),
        lpszClassName: w!("AniCueStudio2"),
        hInstance: module,
        hIcon: LoadIconW(Some(module), PCWSTR(1 as _)).unwrap_or_default(),
        hCursor: LoadCursorW(None, IDC_ARROW)?,
        hbrBackground: CreateSolidBrush(COLORREF(0x1b1717)),
        ..Default::default()
    };
    RegisterClassW(&class);
    let h = CreateWindowExW(
        Default::default(),
        class.lpszClassName,
        w!("AniCue   •   Студия озвучки"),
        WS_POPUP | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU | WS_CLIPCHILDREN,
        CW_USEDEFAULT,
        CW_USEDEFAULT,
        1380,
        870,
        None,
        None,
        Some(module),
        None,
    )?;
    // The restore button must fit smaller displays and the taskbar, too.
    let mut monitor = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    if GetMonitorInfoW(
        windows::Win32::Graphics::Gdi::MonitorFromWindow(h, MONITOR_DEFAULTTONEAREST),
        &mut monitor,
    )
    .as_bool()
    {
        let work = monitor.rcWork;
        let dpi = GetDpiForWindow(h).max(96) as i32;
        let w = work.right - work.left;
        let hgt = work.bottom - work.top;
        let width = (1380 * dpi / 96).min(w * 9 / 10);
        let height = (870 * dpi / 96).min(hgt * 9 / 10);
        SetWindowPos(
            h,
            None,
            work.left + (w - width) / 2,
            work.top + (hgt - height) / 2,
            width,
            height,
            SWP_NOZORDER | SWP_NOACTIVATE,
        )?;
    }
    for (attribute, value) in [
        (DWMWA_USE_IMMERSIVE_DARK_MODE, 1u32),
        (DWMWA_BORDER_COLOR, 0x1b1717u32),
    ] {
        let _ = DwmSetWindowAttribute(
            h,
            attribute,
            (&value as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
    }
    let child = CreateWindowExW(
        Default::default(),
        w!("STATIC"),
        w!(""),
        WS_CHILD | WS_CLIPCHILDREN | WS_CLIPSIBLINGS,
        0,
        0,
        640,
        420,
        Some(h),
        None,
        Some(module),
        None,
    )?;
    Ok((h, child))
}
unsafe fn environment(
    dir: &Path,
    extensions: bool,
    share_audio: bool,
) -> R<ICoreWebView2Environment> {
    let (tx, rx) = mpsc::channel();
    let folder = HSTRING::from(dir);
    let opts = CoreWebView2EnvironmentOptions::default();
    opts.set_are_browser_extensions_enabled(extensions);
    if share_audio {
        // Opt-in per environment. Keep playback within the browser process,
        // one child of the shared window owner. No change to system settings.
        opts.set_additional_browser_arguments("--disable-features=AudioServiceOutOfProcess".into());
    }
    let opts: ICoreWebView2EnvironmentOptions = opts.into();
    CreateCoreWebView2EnvironmentCompletedHandler::wait_for_async_operation(
        Box::new(move |cb| {
            Ok(CreateCoreWebView2EnvironmentWithOptions(
                PCWSTR::null(),
                &folder,
                &opts,
                &cb,
            )?)
        }),
        Box::new(move |status, env| {
            status?;
            let _ = tx.send(env);
            Ok(())
        }),
    )?;
    Ok(rx.recv()?.ok_or("WebView2 Runtime")?)
}
struct Tab {
    ctl: ICoreWebView2Controller,
    view: ICoreWebView2,
    drag: bool,
    isolated: bool,
}
impl Tab {
    // A named profile keeps extensions away from the editor and AniDB.
    // If even profile creation fails, use the standard view with native filters.
    unsafe fn controller(
        env: &ICoreWebView2Environment,
        h: HWND,
        isolated: bool,
    ) -> R<ICoreWebView2Controller> {
        let (tx, rx) = mpsc::channel();
        let base = env.clone();
        CreateCoreWebView2ControllerCompletedHandler::wait_for_async_operation(
            Box::new(move |cb| {
                if isolated {
                    let v10 = base.cast::<ICoreWebView2Environment10>()?;
                    let options = v10.CreateCoreWebView2ControllerOptions()?;
                    options.SetProfileName(w!("AniCueVideo"))?;
                    v10.CreateCoreWebView2ControllerWithOptions(h, &options, &cb)?;
                } else {
                    base.CreateCoreWebView2Controller(h, &cb)?;
                }
                Ok(())
            }),
            Box::new(move |status, c| {
                status?;
                let _ = tx.send(c);
                Ok(())
            }),
        )?;
        Ok(rx.recv()?.ok_or("Контроллер WebView2")?)
    }
    unsafe fn create(
        env: ICoreWebView2Environment,
        h: HWND,
        tab: usize,
        ui: &Ui,
        dir: &Path,
    ) -> R<Self> {
        let (ctl, isolated) = if tab == 1 {
            match Self::controller(&env, h, true) {
                Ok(c) => (c, true),
                Err(_) => (Self::controller(&env, h, false)?, false),
            }
        } else {
            (Self::controller(&env, h, false)?, false)
        };
        ctl.SetIsVisible(false)?;
        if let Ok(c) = ctl.cast::<ICoreWebView2Controller2>() {
            let _ = c.SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                A: 255,
                R: 20,
                G: 20,
                B: 23,
            });
        }
        let view = ctl.CoreWebView2()?;
        let settings = view.Settings()?;
        let drag = tab == 0
            && settings
                .cast::<ICoreWebView2Settings9>()
                .and_then(|s| s.SetIsNonClientRegionSupportEnabled(true))
                .is_ok();
        settings.SetAreHostObjectsAllowed(false)?;
        settings.SetIsWebMessageEnabled(true)?;
        settings.SetAreDevToolsEnabled(false)?;
        settings.SetIsStatusBarEnabled(false)?;
        if let Ok(s) = settings.cast::<ICoreWebView2Settings4>() {
            let _ = s.SetIsPasswordAutosaveEnabled(false);
        }
        if tab == 0 {
            settings.SetAreDefaultContextMenusEnabled(false)?;
            settings.SetIsZoomControlEnabled(false)?;
            if let Ok(s) = settings.cast::<ICoreWebView2Settings3>() {
                let _ = s.SetAreBrowserAcceleratorKeysEnabled(false);
            }
            view.cast::<ICoreWebView2_3>()?
                .SetVirtualHostNameToFolderMapping(
                    w!("app.anicue.invalid"),
                    &HSTRING::from(dir),
                    COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_DENY,
                )?;
        } else {
            let browser = view.clone();
            AddScriptToExecuteOnDocumentCreatedCompletedHandler::wait_for_async_operation(
                Box::new(move |cb| {
                    Ok(browser.AddScriptToExecuteOnDocumentCreated(
                        &HSTRING::from(include_str!("../web/reader.js")),
                        &cb,
                    )?)
                }),
                Box::new(|result, _| result),
            )?;
        }
        let mut token = 0;
        let bus = ui.clone();
        view.add_NavigationStarting(
            &NavigationStartingEventHandler::create(Box::new(move |_, args| {
                if let Some(a) = args {
                    let mut ptr = PWSTR(null_mut());
                    a.Uri(&mut ptr)?;
                    let url = take_pwstr(ptr);
                    if !data::permitted(tab, &url) {
                        a.SetCancel(true)?;
                        if tab != 0 && url != "about:blank" {
                            bus.event(json!({"event":"blocked","tab":tab}))
                        }
                    } else if tab != 0 {
                        let mut nav = 0;
                        a.NavigationId(&mut nav)?;
                        bus.event(json!({"event":"loading","tab":tab,"url":url,"nav":nav}));
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        let bus = ui.clone();
        view.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(move |_, args| {
                if let Some(a) = args {
                    a.SetHandled(true)?;
                    let mut user = BOOL::default();
                    a.IsUserInitiated(&mut user)?;
                    if user.as_bool() && tab != 0 {
                        let mut ptr = PWSTR(null_mut());
                        a.Uri(&mut ptr)?;
                        let url = take_pwstr(ptr);
                        if data::permitted(tab, &url) {
                            bus.event(json!({"cmd":"go","tab":tab,"url":url}));
                        }
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        let bus = ui.clone();
        view.add_WebMessageReceived(
            &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                if let Some(a) = args {
                    let mut ptr = PWSTR(null_mut());
                    a.Source(&mut ptr)?;
                    let url = take_pwstr(ptr);
                    if !data::permitted(tab, &url) {
                        return Ok(());
                    }
                    let mut ptr = PWSTR(null_mut());
                    a.WebMessageAsJson(&mut ptr)?;
                    let s = take_pwstr(ptr);
                    if s.len()
                        > if tab == 0 {
                            data::LIMIT + 65536
                        } else {
                            1_500_000
                        }
                    {
                        return Ok(());
                    }
                    if let Ok(v) = serde_json::from_str::<Value>(&s) {
                        // No untrusted page can dispatch native commands or mint a reply.
                        if tab == 0 && v["cmd"].is_string() {
                            if v["cmd"] == "bounds" && SIZING.get() {
                                // The trusted editor measured the new player rectangle. These
                                // updates must reach the native child before the drag ends.
                                LIVE.with(|state| {
                                    if let Some(f) = state.borrow_mut().as_mut() {
                                        let active = v["tab"].as_u64().unwrap_or(0) as usize;
                                        if active <= 2 {
                                            if f.active != active {
                                                f.full = false;
                                            }
                                            f.active = active;
                                            f.rect = viewport(&v);
                                        }
                                    }
                                });
                                let _ = PostMessageW(
                                    Some(HWND(bus.hwnd as _)),
                                    LAYOUT,
                                    WPARAM(0),
                                    LPARAM(0),
                                );
                            }
                            bus.event(v)
                        } else if tab != 0 && v["anicue"] == 2 {
                            bus.event(json!({"event":"page","tab":tab,"url":url,"page":v}))
                        }
                    }
                }
                Ok(())
            })),
            &mut token,
        )?;
        if tab != 0 {
            let bus = ui.clone();
            view.add_HistoryChanged(&HistoryChangedEventHandler::create(Box::new(move |v,_|{
 if let Some(v)=v{
 let mut p=PWSTR(null_mut());v.Source(&mut p)?;let url=take_pwstr(p);
 let(mut back,mut forward)=(BOOL::default(),BOOL::default());
 v.CanGoBack(&mut back)?;v.CanGoForward(&mut forward)?;
 if data::permitted(tab,&url){bus.event(json!({"event":"history","tab":tab,"url":url,"back":back.as_bool(),"forward":forward.as_bool()}));}
 } Ok(())
 })),&mut token)?;
            let bus = ui.clone();
            view.add_NavigationCompleted(&NavigationCompletedEventHandler::create(Box::new(move |v,args|{
 if let (Some(v),Some(a))=(v,args){
 let mut p=PWSTR(null_mut());v.Source(&mut p)?;
 let mut good=BOOL::default();a.IsSuccess(&mut good)?;
 let mut nav = 0;
 a.NavigationId(&mut nav)?;
 let mut code = 0;
 if let Ok(info) = a.cast::<ICoreWebView2NavigationCompletedEventArgs2>() {
     let _ = info.HttpStatusCode(&mut code);
 }
 let mut error = COREWEBVIEW2_WEB_ERROR_STATUS_UNKNOWN;
 let _ = a.WebErrorStatus(&mut error);
 bus.event(json!({"event":"loaded","tab":tab,"url":take_pwstr(p),"ok":good.as_bool() && code < 400,
    "nav":nav,"cancelled":error == COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED}));
 }Ok(())
 })),&mut token)?;
            let bus = ui.clone();
            view.add_ContainsFullScreenElementChanged(
                &ContainsFullScreenElementChangedEventHandler::create(Box::new(move |v, _| {
                    if let Some(v) = v {
                        let mut b = BOOL::default();
                        v.ContainsFullScreenElement(&mut b)?;
                        bus.event(json!({"cmd":"full","tab":tab,"yes":b.as_bool()}));
                    }
                    Ok(())
                })),
                &mut token,
            )?;
        }
        Ok(Self {
            ctl,
            view,
            drag,
            isolated,
        })
    }
    unsafe fn send(&self, v: &Value) {
        let _ = self
            .view
            .PostWebMessageAsJson(&HSTRING::from(v.to_string()));
    }
    unsafe fn exec(&self, js: &str) {
        let _ = self.view.ExecuteScript(
            &HSTRING::from(js),
            &ExecuteScriptCompletedHandler::create(Box::new(|_, _| Ok(()))),
        );
    }
}
struct Workers {
    alternatives: mpsc::Sender<Value>,
    writes: mpsc::Sender<Value>,
    images: mpsc::Sender<Value>,
    names: mpsc::Sender<Value>,
}
impl Workers {
    fn start(dir: &Path, ui: &Ui) -> Self {
        let (writes, rx) = mpsc::channel::<Value>();
        let bus = ui.clone();
        let root = dir.to_owned();
        thread::spawn(move || {
            for v in rx {
                bus.reply(&v["id"], json!(data::save(&root, &v["data"]).is_ok()))
            }
        });
        let (alternatives, rx) = mpsc::channel::<Value>();
        let bus = ui.clone();
        thread::spawn(move || {
            while let Ok(mut v) = rx.recv() {
                // Only the latest search can still be displayed by the editor.
                for next in rx.try_iter() {
                    bus.reply(&v["id"], Value::Null);
                    v = next;
                }
                bus.reply(
                    &v["id"],
                    json!(net::alternative(v["query"].as_str().unwrap_or(""))),
                );
            }
        });
        let (names, rx) = mpsc::channel::<Value>();
        let bus = ui.clone();
        let root = dir.to_owned();
        thread::spawn(move || {
            let mut index = None;
            let catalog = data::Catalog::bundled();
            for v in rx {
                if v["cmd"] == "archive" {
                    bus.reply(&v["id"], json!(net::season(v["aid"].as_u64().unwrap_or(0))));
                    continue;
                }
                let aid = catalog.lookup(&v, || {
                    index
                        .get_or_insert_with(|| net::index(&root))
                        .find(&v["names"])
                });
                bus.reply(&v["id"], json!(aid))
            }
        });
        // WebView2 can populate faces while all network workers are waiting for
        // WinHTTP. Never queue cache hits or browser saves behind network I/O.
        let (images, inbox) = mpsc::channel::<Value>();
        let (downloads, rx) = mpsc::channel::<(std::time::Instant, Value)>();
        let root = dir.to_owned();
        let bus = ui.clone();
        thread::spawn(move || {
            for v in inbox {
                let url = v["url"].as_str().unwrap_or_default();
                if v["cmd"] == "storePortrait" {
                    if let Some(image) = v["image"].as_str() {
                        net::store_portrait(&root, url, image);
                    }
                    continue;
                }
                if v["refresh"] != true {
                    if let Some(data) = net::cached_portrait(&root, url) {
                        bus.reply(&v["id"], json!(data));
                        continue;
                    }
                }
                if downloads.send((std::time::Instant::now(), v)).is_err() {
                    break;
                }
            }
        });
        let q = Arc::new(Mutex::new(rx));
        for _ in 0..3 {
            let q = q.clone();
            let bus = ui.clone();
            let root = dir.to_owned();
            thread::spawn(move || loop {
                let task = match q.lock() {
                    Ok(g) => g.recv(),
                    Err(_) => return,
                };
                let Ok((queued, v)) = task else { return };
                let url = v["url"].as_str().unwrap_or_default();
                // The editor expires photo requests after 32 seconds.
                let data = if queued.elapsed().as_secs() >= 32 {
                    None
                } else {
                    net::portrait(&root, url, v["refresh"] == true)
                };
                bus.reply(&v["id"], json!(data));
            });
        }
        Self {
            alternatives,
            writes,
            images,
            names,
        }
    }
}
struct App {
    hwnd: HWND,
    child: HWND,
    shell: Tab,
    browsers: [Option<Tab>; 2],
    env: ICoreWebView2Environment,
    ui: Ui,
    active: usize,
    full: bool,
    rect: RECT,
    dir: PathBuf,
    worker: Workers,
    updater: crate::updates::Updater,
    share_audio: bool,
    audio_check: Option<thread::JoinHandle<()>>,
    closing: bool,
    shield: Shield,
}
impl FrameLayout {
    unsafe fn apply(&self) -> R<()> {
        let mut r = RECT::default();
        GetClientRect(self.hwnd, &mut r)?;
        if IsIconic(self.hwnd).as_bool() || r.right <= 0 || r.bottom <= 0 {
            return Ok(());
        }
        let edge = grip(self.hwnd);
        r.left += edge;
        r.top += edge;
        r.right -= edge;
        r.bottom -= edge;
        self.shell.SetBounds(r)?;
        let b = if self.full {
            r
        } else {
            RECT {
                left: self.rect.left + edge,
                top: self.rect.top + edge,
                right: self.rect.right + edge,
                bottom: self.rect.bottom + edge,
            }
        };
        let w = b.right.min(r.right) - b.left;
        let h = b.bottom.min(r.bottom) - b.top;
        if self.active == 0 || w < 5 || h < 5 {
            let _ = ShowWindow(self.child, SW_HIDE);
            for tab in self.browsers.iter().flatten() {
                tab.SetIsVisible(false)?
            }
        } else {
            SetWindowPos(
                self.child,
                Some(HWND_TOP),
                b.left,
                b.top,
                w,
                h,
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            )?;
            for (idx, t) in self.browsers.iter().enumerate() {
                let Some(t) = t else { continue };
                let i = idx + 1;
                t.SetBounds(RECT {
                    left: 0,
                    top: 0,
                    right: w,
                    bottom: h,
                })?;
                t.SetIsVisible(i == self.active)?;
                t.NotifyParentWindowPositionChanged()?;
            }
        }
        Ok(())
    }
}
impl App {
    unsafe fn layout(&self) -> R<()> {
        let f = FrameLayout {
            hwnd: self.hwnd,
            child: self.child,
            shell: self.shell.ctl.clone(),
            browsers: self
                .browsers
                .each_ref()
                .map(|t| t.as_ref().map(|v| v.ctl.clone())),
            active: self.active,
            full: self.full,
            rect: self.rect,
        };
        LIVE.with(|state| state.replace(Some(f.clone())));
        f.apply()
    }
    unsafe fn dispatch(&mut self, v: Value) -> R<bool> {
        let tab = match v["tab"].as_u64() {
            Some(1) => 1,
            Some(2) => 2,
            _ => 0,
        };
        // The start screen and local player do not allocate remote browser views.
        if tab != 0
            && self.browsers[tab - 1].is_none()
            && matches!(v["cmd"].as_str(), Some("go" | "bounds"))
        {
            let remote = Tab::create(
                self.env.clone(),
                self.child,
                tab,
                &self.ui,
                &self.dir.join("ui"),
            )?;
            remote.ctl.SetBounds(RECT {
                left: 0,
                top: 0,
                right: 1080,
                bottom: 760,
            })?;
            if tab == 1 {
                self.shield.attach(&remote.view, &self.env, remote.isolated);
                self.shell.send(&self.shield.status());
            } else if tab == 2 {
                let _ = observe_portraits(&remote.view, self.ui.clone(), self.dir.clone());
            }
            self.browsers[tab - 1] = Some(remote);
        }
        let shell = &self.shell;
        let target = if tab == 0 {
            shell
        } else {
            let Some(t) = &self.browsers[tab - 1] else {
                return Ok(true);
            };
            t
        };
        match v["cmd"].as_str().unwrap_or_default() {
            "init" => {
                let source = self.dir.join("studio.json");
                let prev = self.dir.join("studio.bak");
                let saved = data::load(&source);
                let backup = if saved.is_none() {
                    data::load(&prev)
                } else {
                    None
                };
                let legacy = self
                    .dir
                    .parent()
                    .and_then(|p| data::load(&p.join("AniCue").join("studio.json")));
                let broken = source.exists() && saved.is_none() && backup.is_none();
                let recovered = backup.is_some();
                shell.send(&json!({"event":"reply","id":v["id"],"data":{
                    "state":saved.or(backup),"legacy":legacy,"recovered":recovered,"broken":broken,
                    "shield":self.shield.status(),"drag":shell.drag,"maximized":IsZoomed(self.hwnd).as_bool(),
                    "version":env!("CARGO_PKG_VERSION"),"updateResult":self.updater.previous_result(),
                    "bundledPortraits":cfg!(bundled_portraits),
                    "shareAudio":self.share_audio,
                    "shareAudioRequested":self.dir.join("share-audio.enabled").is_file()
                }}))
            }
            "checkUpdate" | "downloadUpdate" if tab == 0 => {
                if let Err(e) = self.updater.request(v["cmd"] == "downloadUpdate") {
                    shell.send(&json!({"event":"update","status":"error","message":e.to_string()}));
                }
            }
            "installUpdate" if tab == 0 && !self.closing => {
                match self
                    .updater
                    .launch(v["version"].as_str().unwrap_or_default())
                {
                    Ok(()) => return Ok(false),
                    Err(e) => shell
                        .send(&json!({"event":"update","status":"error","message":e.to_string()})),
                }
            }
            "window" if tab == 0 => match v["action"].as_str() {
                Some("minimize") => {
                    let _ = ShowWindow(self.hwnd, SW_MINIMIZE);
                }
                Some("maximize") => {
                    let cmd = if IsZoomed(self.hwnd).as_bool() {
                        SW_RESTORE
                    } else {
                        SW_MAXIMIZE
                    };
                    let _ = ShowWindow(self.hwnd, cmd);
                }
                Some("close") => PostMessageW(Some(self.hwnd), WM_CLOSE, WPARAM(0), LPARAM(0))?,
                Some("drag") if !shell.drag => {
                    let mut p = POINT::default();
                    GetCursorPos(&mut p)?;
                    let _ = ReleaseCapture();
                    let coords =
                        LPARAM(((p.x as u16 as u32) | ((p.y as u16 as u32) << 16)) as isize);
                    SendMessageW(
                        self.hwnd,
                        WM_NCLBUTTONDOWN,
                        Some(WPARAM(HTCAPTION as usize)),
                        Some(coords),
                    );
                }
                _ => {}
            },
            "shield" if tab == 0 => {
                if let Some(next) = v["enabled"].as_bool() {
                    let state = self
                        .shield
                        .set(self.browsers[0].as_ref().map(|t| &t.view), next);
                    shell.send(&state);
                }
            }
            "save" => self.worker.writes.send(v)?,
            "alternative" if tab == 0 => self.worker.alternatives.send(v)?,
            "photo" | "storePortrait" => self.worker.images.send(v)?,
            "lookup" | "archive" => self.worker.names.send(v)?,
            "shareAudio" if tab == 0 => {
                let file = self.dir.join("share-audio.enabled");
                let ok = match v["enabled"].as_bool() {
                    Some(true) => data::write(&file, b"1").is_ok(),
                    Some(false) => match fs::remove_file(file) {
                        Ok(()) => true,
                        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
                    },
                    None => false,
                };
                self.ui.reply(&v["id"], json!(ok));
            }
            "checkAudio" if tab == 0 => {
                if self
                    .audio_check
                    .as_ref()
                    .is_some_and(|job| !job.is_finished())
                {
                    self.ui.reply(&v["id"], Value::Null);
                } else {
                    let bus = self.ui.clone();
                    let id = v["id"].clone();
                    self.audio_check = Some(thread::spawn(move || {
                        let frames = crate::share_audio::measure().ok();
                        bus.reply(&id, json!(frames));
                    }));
                }
            }
            "mute" => {
                if let Some(player) = &self.browsers[0] {
                    if let Ok(ctrl) = player.view.cast::<ICoreWebView2_8>() {
                        let _ = ctrl.SetIsMuted(v["value"].as_bool().unwrap_or(false));
                    }
                }
            }
            "bounds" => {
                self.rect = viewport(&v);
                if self.active != tab {
                    self.full = false
                }
                self.active = tab;
                self.layout()?;
            }
            "go" if tab != 0 => {
                let url = v["url"].as_str().unwrap_or_default();
                if data::permitted(tab, url) {
                    target.view.Navigate(&HSTRING::from(url))?
                } else {
                    shell.send(&json!({"event":"blocked","tab":tab}))
                }
            }
            "back" if tab != 0 => target.view.GoBack()?,
            "forward" if tab != 0 => target.view.GoForward()?,
            "reload" if tab != 0 => target.view.Reload()?,
            "full" if self.active == tab => {
                self.full = v["yes"].as_bool().unwrap_or(false);
                self.layout()?;
            }
            "scan" if tab != 0 => target.exec("window.__aniCueRead?.(true)"),
            "episode" if tab == 1 => {
                if let Some(n @ 1..=15000) = v["n"].as_u64() {
                    target.exec(&format!("window.__aniCueEpisode?.({n})"))
                }
            }
            "exit" => return Ok(false),
            "bye" if self.closing => return Ok(false),
            "stay" => {
                self.closing = false;
                let _ = KillTimer(Some(self.hwnd), 231);
            }
            "" => shell.send(&v),
            _ => {}
        }
        Ok(true)
    }
    unsafe fn pump(&mut self, rx: mpsc::Receiver<Value>) -> R<()> {
        self.layout()?;
        self.shell.ctl.SetIsVisible(true)?;
        self.shell.view.Navigate(&HSTRING::from(data::UI))?;
        let _ = ShowWindow(self.hwnd, SW_SHOWMAXIMIZED);
        let mut msg = MSG::default();
        'all: while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
            if msg.hwnd == self.hwnd {
                match msg.message {
                    WAKE => {
                        // A Windows sizing loop can accumulate many successive sizes.
                        // Preserve all other IPC ordering and only apply the last size.
                        let mut events = rx.try_iter().peekable();
                        while let Some(v) = events.next() {
                            if v["cmd"] == "bounds"
                                && events.peek().is_some_and(|next| next["cmd"] == "bounds")
                            {
                                continue;
                            }
                            match self.dispatch(v) {
                                Ok(false) => break 'all,
                                Ok(true) => {}
                                Err(_) => self.shell.send(&json!({"event":"error"})),
                            }
                        }
                        continue;
                    }
                    LAYOUT => {
                        let _ = self.layout();
                        self.shell.send(
                            &json!({"event":"window","maximized":IsZoomed(self.hwnd).as_bool()}),
                        );
                        continue;
                    }
                    MOVED => {
                        for t in self.browsers.iter().flatten().chain([&self.shell]) {
                            let _ = t.ctl.NotifyParentWindowPositionChanged();
                        }
                        continue;
                    }
                    QUIT => {
                        if !self.closing {
                            self.closing = true;
                            SetTimer(Some(self.hwnd), 231, 5000, None);
                            self.shell.send(&json!({"event":"closing"}));
                        }
                        continue;
                    }
                    WM_TIMER if msg.wParam.0 == 231 => break,
                    _ => {}
                }
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        LIVE.with(|state| state.take());
        for t in self.browsers.iter().flatten().chain([&self.shell]) {
            let _ = t.ctl.Close();
        }
        let _ = DestroyWindow(self.hwnd);
        Ok(())
    }
}
fn install(dir: &Path) -> R<()> {
    fs::create_dir_all(dir.join("portraits"))?;
    macro_rules! assets{
 ($($file:literal),*)=>{$(
 let file=dir.join($file);let b=include_bytes!(concat!("../web/",$file));
 if fs::read(&file).ok().as_deref()!=Some(&b[..]){fs::write(file,b)?}
 )*}
 }
    assets!(
        "index.html",
        "ui.css",
        "app.js",
        "cast.js",
        "offline.js",
        "portraits.js"
    );
    #[cfg(bundled_portraits)]
    assets!(
        "portraits/65140.png",
        "portraits/65135.png",
        "portraits/325409.jpg",
        "portraits/325405.jpg",
        "portraits/65142.png",
        "portraits/65144.png",
        "portraits/322305.jpg",
        "portraits/65146.png",
        "portraits/65143.png",
        "portraits/325406.jpg",
        "portraits/325407.jpg",
        "portraits/297980.jpg"
    );
    assets!(
        "font.css",
        "png.js",
        "icons.js",
        "subs.js",
        "reader.js",
        "mark.svg",
        "onest-cyrillic-wght-normal.woff2",
        "onest-latin-wght-normal.woff2",
        "onest-cyrillic-ext-wght-normal.woff2",
        "onest-latin-ext-wght-normal.woff2"
    );
    Ok(())
}
unsafe fn session() -> R<()> {
    let dir =
        PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or("LOCALAPPDATA")?).join("AniCue2");
    fs::create_dir_all(dir.join("faces"))?;
    let _lock = match fs::OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(false)
        .share_mode(0)
        .open(dir.join("session.lock"))
    {
        Ok(f) => f,
        Err(e) if e.raw_os_error() == Some(32) => {
            if let Ok(h) = FindWindowW(w!("AniCueStudio2"), PCWSTR::null()) {
                if IsIconic(h).as_bool() {
                    let _ = ShowWindow(h, SW_RESTORE);
                }
                let _ = SetForegroundWindow(h);
            }
            return Ok(());
        }
        Err(e) => return Err(e.into()),
    };
    let home = dir.join("ui");
    install(&home)?;
    let profile = dir.join("Browser");
    let mut share_audio = dir.join("share-audio.enabled").is_file();
    let open =
        |mode| environment(&profile, true, mode).or_else(|_| environment(&profile, false, mode));
    let env = match open(share_audio) {
        Ok(env) => env,
        Err(_) if share_audio => {
            share_audio = false;
            open(false)?
        }
        Err(error) => return Err(error),
    };
    let shield = Shield::new(&dir);
    let (hwnd, child) = frame()?;
    let (tx, rx) = mpsc::channel();
    let ui = Ui {
        hwnd: hwnd.0 as usize,
        tx,
    };
    let shell = Tab::create(env.clone(), hwnd, 0, &ui, &home)?;
    let worker = Workers::start(&dir, &ui);
    let bus = ui.clone();
    let updater = crate::updates::Updater::start(dir.clone(), move |event| bus.event(event));
    let mut app = App {
        hwnd,
        child,
        shell,
        browsers: [None, None],
        ui,
        env,
        active: 0,
        rect: RECT::default(),
        full: false,
        dir,
        worker,
        updater,
        share_audio,
        audio_check: None,
        closing: false,
        shield,
    };
    app.pump(rx)
}
pub fn run() {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() {
            let _ = MessageBoxW(
                None,
                w!("Не удалось запустить COM."),
                w!("AniCue"),
                MB_ICONERROR,
            );
            return;
        }
        if let Err(e) = session() {
            let _=MessageBoxW(None,&HSTRING::from(format!("Не удалось запустить AniCue.\nПроверь, что установлен Microsoft Edge WebView2 Runtime и доступна папка %LOCALAPPDATA%.\n\n{e}")),w!("AniCue"),MB_ICONERROR);
        }
        CoUninitialize()
    }
}

#[test]
#[ignore = "Windows audio endpoint and WebView2, short low-level test signal"]
fn webview_window_audio() -> R<()> {
    use std::time::{Duration, Instant};
    unsafe {
        CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
        let root = std::env::current_dir()?.join("target").join(format!(
            "anicue-sound-{}-{}",
            std::process::id(),
            CoCreateGuid()?.data1
        ));
        let dir = root.join("ui");
        fs::create_dir_all(&dir)?;
        // No network access, microphone or user profile.
        fs::write(
            dir.join("index.html"),
            r#"<!doctype html><title>PCM test</title>
        <script>
        const ctx = new AudioContext();
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        gain.gain.value = 0.003;
        osc.frequency.value = 380;
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + 0.4);
        osc.stop(ctx.currentTime + 2.4);
        ctx.resume();
        </script>"#,
        )?;
        let compat = std::env::var_os("ANICUE_AUDIO_BASELINE").is_none();
        let env = environment(&root.join("Browser"), true, compat)?;
        let (hwnd, _) = frame()?;
        let (tx, _rx) = mpsc::channel();
        let ui = Ui {
            hwnd: hwnd.0 as usize,
            tx,
        };
        let shell = Tab::create(env, hwnd, 0, &ui, &dir)?;
        let mut pid = 0;
        shell.view.BrowserProcessId(&mut pid)?;
        assert_ne!(pid, std::process::id());
        // Also cover starting a stream once the web player is already playing.
        let late = std::env::var_os("ANICUE_AUDIO_LATE").is_some();
        let measure = thread::spawn(move || {
            if late {
                thread::sleep(Duration::from_millis(1150));
            }
            crate::share_audio::measure()
        });
        shell.ctl.SetIsVisible(true)?;
        shell.view.Navigate(&HSTRING::from(data::UI))?;
        let deadline = Instant::now() + Duration::from_secs(12);
        while !measure.is_finished() && Instant::now() < deadline {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            thread::sleep(Duration::from_millis(10));
        }
        shell.ctl.Close()?;
        let _ = DestroyWindow(hwnd);
        assert!(measure.is_finished());
        let frames = measure.join().expect("Windows application audio probe")?;
        println!(
            "WebView2 {pid}, owner {}, compatibility {compat}: {frames} frames at 48 kHz",
            std::process::id()
        );
        if compat {
            assert!((if late { 25000..=108000 } else { 70000..=108000 }).contains(&frames));
        }
        Ok(())
    }
}
