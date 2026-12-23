//! All browser extension and filter operations are restricted to the video tab.
//! WebView2 owns the extension instance. The native filter works with or without it.
use crate::{block, bundle};
use serde_json::{json, Value};
use std::{
    cell::Cell,
    fs,
    path::{Path, PathBuf},
    ptr::null_mut,
    rc::Rc,
    sync::mpsc,
};
use webview2_com::{Microsoft::Web::WebView2::Win32::*, *};
use windows::core::{w, Interface, BOOL, HSTRING, PWSTR};
type R<T> = std::result::Result<T, Box<dyn std::error::Error>>;

pub struct Shield {
    enabled: Rc<Cell<bool>>,
    dir: PathBuf,
    native: bool,
    ready: bool,
    isolated: bool,
    extension: Option<ICoreWebView2BrowserExtension>,
    script: Option<String>,
}
impl Shield {
    pub fn new(dir: &Path) -> Self {
        let enabled = fs::read(dir.join("shield.txt")).ok().as_deref() != Some(b"off");
        Self {
            enabled: Rc::new(Cell::new(enabled)),
            dir: dir.into(),
            native: false,
            ready: false,
            isolated: false,
            extension: None,
            script: None,
        }
    }
    pub unsafe fn status(&self) -> Value {
        json!({"event":"shield","enabled":self.enabled.get(),"ready":self.ready,
            "extension":self.extension.as_ref().is_some_and(|ext|is_enabled(ext).unwrap_or(false)),
            "network":self.native,"cosmetic":self.script.is_some()})
    }
    pub unsafe fn attach(
        &mut self,
        view: &ICoreWebView2,
        env: &ICoreWebView2Environment,
        isolated: bool,
    ) {
        self.isolated = isolated;
        self.native = register_filter(view, env.clone(), self.enabled.clone()).is_ok();
        self.ready = true;
        if self.apply(view, self.enabled.get()).is_err()
            && self
                .extension
                .as_ref()
                .is_some_and(|ext| is_enabled(ext).unwrap_or(false))
        {
            self.enabled.set(true);
        }
    }
    pub unsafe fn set(&mut self, view: Option<&ICoreWebView2>, enabled: bool) -> Value {
        let mut failure = false;
        if let Some(view) = view {
            let previous = self.enabled.get();
            if self.apply(view, enabled).is_err() {
                failure = true;
                let _ = self.apply(view, previous);
            }
            if self.enabled.get() != previous {
                let _ = view.Reload();
            }
        } else {
            self.enabled.set(enabled);
        }
        let saved = fs::write(
            self.dir.join("shield.txt"),
            if self.enabled.get() { "on" } else { "off" },
        )
        .is_ok();
        let mut status = self.status();
        status["changed"] = json!(true);
        status["failed"] = json!(failure);
        status["saved"] = json!(saved);
        status
    }
    unsafe fn apply(&mut self, view: &ICoreWebView2, enabled: bool) -> R<()> {
        if self.isolated && self.extension.is_none() {
            self.extension = find_or_install(view, &self.dir, enabled).ok().flatten();
        }
        if let Some(ext) = self.extension.as_ref() {
            if is_enabled(ext).ok() != Some(enabled) {
                let instance = ext.clone();
                let result = BrowserExtensionEnableCompletedHandler::wait_for_async_operation(
                    Box::new(move |cb| Ok(instance.Enable(enabled, &cb)?)),
                    Box::new(|result| result),
                );
                // Never report a successful opt-out if WebView2 did not disable uBOL.
                if !enabled {
                    result?;
                    if is_enabled(ext)? {
                        return Err("uBOL still enabled".into());
                    }
                }
            }
        }
        if enabled {
            if self.script.is_none() {
                self.script = add_css_script(view).ok()
            }
        } else if let Some(id) = &self.script {
            view.RemoveScriptToExecuteOnDocumentCreated(&HSTRING::from(id.as_str()))?;
            self.script = None;
        }
        self.enabled.set(enabled);
        Ok(())
    }
}
unsafe fn is_enabled(ext: &ICoreWebView2BrowserExtension) -> R<bool> {
    let mut enabled = BOOL::default();
    ext.IsEnabled(&mut enabled)?;
    Ok(enabled.as_bool())
}

unsafe fn find_or_install(
    view: &ICoreWebView2,
    dir: &Path,
    enabled: bool,
) -> R<Option<ICoreWebView2BrowserExtension>> {
    let profile = view
        .cast::<ICoreWebView2_13>()?
        .Profile()?
        .cast::<ICoreWebView2Profile7>()?;
    let folder = if enabled {
        Some(bundle::install(dir)?)
    } else {
        None
    };
    let p = profile.clone();
    let (tx, rx) = mpsc::channel();
    ProfileGetBrowserExtensionsCompletedHandler::wait_for_async_operation(
        Box::new(move |cb| Ok(p.GetBrowserExtensions(&cb)?)),
        Box::new(move |status, list| {
            status?;
            let _ = tx.send(list);
            Ok(())
        }),
    )?;
    if let Some(list) = rx.recv()? {
        let mut n = 0;
        list.Count(&mut n)?;
        for i in 0..n {
            let item = list.GetValueAtIndex(i)?;
            let mut name = PWSTR(null_mut());
            item.Name(&mut name)?;
            if take_pwstr(name).eq_ignore_ascii_case("uBlock Origin Lite") {
                return Ok(Some(item));
            }
        }
    }
    let Some(extension) = folder else {
        return Ok(None);
    };
    let path = HSTRING::from(extension.as_path());
    let (tx, rx) = mpsc::channel();
    ProfileAddBrowserExtensionCompletedHandler::wait_for_async_operation(
        Box::new(move |cb| Ok(profile.AddBrowserExtension(&path, &cb)?)),
        Box::new(move |status, item| {
            status?;
            let _ = tx.send(item);
            Ok(())
        }),
    )?;
    Ok(rx.recv()?)
}

unsafe fn add_css_script(view: &ICoreWebView2) -> R<String> {
    let (tx, rx) = mpsc::channel();
    let browser = view.clone();
    AddScriptToExecuteOnDocumentCreatedCompletedHandler::wait_for_async_operation(
        Box::new(move |cb| {
            Ok(browser.AddScriptToExecuteOnDocumentCreated(
                &HSTRING::from(include_str!("../web/ads.js")),
                &cb,
            )?)
        }),
        Box::new(move |status, id| {
            status?;
            let _ = tx.send(id);
            Ok(())
        }),
    )?;
    Ok(rx.recv()?)
}

unsafe fn register_filter(
    view: &ICoreWebView2,
    env: ICoreWebView2Environment,
    enabled: Rc<Cell<bool>>,
) -> R<()> {
    let mut token = 0;
    view.add_WebResourceRequested(
        &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
            if !enabled.get() {
                return Ok(());
            }
            if let Some(a) = args {
                let request = a.Request()?;
                let mut uri = PWSTR(null_mut());
                request.Uri(&mut uri)?;
                if block::blocks(&take_pwstr(uri)) {
                    let response = env.CreateWebResourceResponse(
                        None,
                        403,
                        w!("Blocked by AniCue"),
                        w!("Cache-Control: no-store\r\n"),
                    )?;
                    a.SetResponse(&response)?;
                }
            }
            Ok(())
        })),
        &mut token,
    )?;
    for filter in [w!("https://*"), w!("http://*")] {
        if let Ok(v) = view.cast::<ICoreWebView2_22>() {
            if v.AddWebResourceRequestedFilterWithRequestSourceKinds(
                filter,
                COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
                COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
            )
            .is_ok()
            {
                continue;
            }
        }
        view.AddWebResourceRequestedFilter(filter, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL)?;
    }
    Ok(())
}
