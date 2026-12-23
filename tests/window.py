"""Windows-only smoke test of the compiled shell, in a disposable local profile."""
import ctypes as C
from ctypes import wintypes as W
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
TARGET = Path(os.environ.get("CARGO_TARGET_DIR", ROOT/"target")).resolve()
user = C.WinDLL("user32", use_last_error=True)
user.SetThreadDpiAwarenessContext(C.c_void_p(-4))
callback = C.WINFUNCTYPE(W.BOOL, W.HWND, W.LPARAM)
user.GetParent.restype = W.HWND
user.GetDpiForWindow.argtypes = [W.HWND]
user.SendMessageTimeoutW.argtypes = [W.HWND, W.UINT, W.WPARAM, W.LPARAM, W.UINT, W.UINT, C.c_void_p]
user.SetWindowPos.argtypes = [W.HWND, W.HWND, C.c_int, C.c_int, C.c_int, C.c_int, W.UINT]

def rectangles(parent=None, pid=None):
    results = []
    @callback
    def collect(hwnd, _):
        thread_pid = W.DWORD()
        user.GetWindowThreadProcessId(hwnd, C.byref(thread_pid))
        if pid and thread_pid.value != pid:
            return True
        name, rect = C.create_unicode_buffer(256), W.RECT()
        if user.GetClassNameW(hwnd, name, 256) and user.GetClientRect(hwnd, C.byref(rect)):
            results.append((hwnd, name.value, rect.right, rect.bottom))
        return True
    if parent:
        user.EnumChildWindows(parent, collect, 0)
    else:
        user.EnumWindows(collect, 0)
    return results

def wait_for(get, seconds=5):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        result = get()
        if result:
            return result
        time.sleep(.025)
    return None

def message(hwnd, number):
    result = C.c_size_t()
    assert user.SendMessageTimeoutW(hwnd, number, 0, 0, 2, 4000, C.byref(result)), C.get_last_error()

def check(proc, receipt):
    frame = wait_for(lambda: next((h for h,c,*_ in rectangles(pid=proc.pid) if c=="AniCueStudio2"),None),25)
    assert frame, (proc.poll(),rectangles(pid=proc.pid))
    # The browser HWND exists before the application finishes its startup
    # ShowWindow call. The native init handler consumes this test receipt once
    # the editor and its message loop are ready, even on a slow first launch.
    assert wait_for(lambda: not receipt.exists(), 30), "editor init timed out"
    child = wait_for(lambda: next((h for h,c,w,_ in rectangles(frame)
                                    if c.startswith("Chrome_WidgetWin") and user.GetParent(h)==frame and w>400),None),15)
    assert child, rectangles(frame)
    dpi = user.GetDpiForWindow(frame)
    scale = dpi / 96
    border = 2*((5*dpi+48)//96)
    if user.IsZoomed(frame):
        frame_size = next((w,h) for hwnd,_,w,h in rectangles(pid=proc.pid) if hwnd==frame)
        assert wait_for(lambda: any(hwnd==child and (cw,ch)==frame_size
                                    for hwnd,_,cw,ch in rectangles(frame)),2), (frame_size,rectangles(frame))
        # The app opens maximized by design. Restore its normal bounds without
        # activating it before exercising the edges of the restored frame.
        user.ShowWindowAsync(frame,4)  # SW_SHOWNOACTIVATE
        if not wait_for(lambda: not user.IsZoomed(frame),2):
            user.PostMessageW(frame,0x0112,0xf120,0)  # WM_SYSCOMMAND / SC_RESTORE
        assert wait_for(lambda: not user.IsZoomed(frame),3), "window did not restore"
    restored = next((w,h) for hwnd,_,w,h in rectangles(pid=proc.pid) if hwnd==frame)
    assert wait_for(lambda: any(hwnd==child and (cw+border,ch+border)==restored
                                for hwnd,_,cw,ch in rectangles(frame)),3), restored
    print("Restored frame",restored,flush=True)
    def size(width,height):
        w,h = round(width*scale)+border, round(height*scale)+border
        # SWP_NOMOVE, NOZORDER and NOACTIVATE. Leave the user's current window alone.
        assert user.SetWindowPos(frame,None,0,0,w,h,0x16)
        def verify():
            return (any(hwnd==frame and (cw,ch)==(w,h) for hwnd,_,cw,ch in rectangles(pid=proc.pid))
                    and any(c.startswith("Chrome_WidgetWin") and user.GetParent(hwnd)==frame
                            and (cw,ch)==(w-border,h-border) for hwnd,c,cw,ch in rectangles(frame)))
        assert wait_for(verify,3), ((width,height),dpi,user.IsZoomed(frame),rectangles(frame),rectangles(pid=proc.pid))
        time.sleep(.08)
        assert verify(), ((width,height),dpi,user.IsZoomed(frame),rectangles(frame),rectangles(pid=proc.pid))
    size(1310,810)
    message(frame,0x0231)  # WM_ENTERSIZEMOVE
    for pair in [(1230,690),(960,600),(820,530),(710,505),(500,410),(675,448),(1220,685)]:
        size(*pair)
    message(frame,0x0232)  # WM_EXITSIZEMOVE
    size(930,605)
    size(500,410)
    print("WebView2 follows all 10 sizes inside and outside live resize, DPI",dpi)

def main():
    with tempfile.TemporaryDirectory(dir=TARGET, prefix='window-', ignore_cleanup_errors=True) as tmp:
        folder = Path(tmp)
        exe = folder/'AniCue.exe'
        release = TARGET/'x86_64-pc-windows-gnu/release'
        shutil.copyfile(release/'anicue.exe',exe)
        shutil.copyfile(release/'WebView2Loader.dll',folder/'WebView2Loader.dll')
        profile = folder/'AniCue2'
        profile.mkdir()
        state = dict(version=2,active='qa',fetch=False,checkUpdates=False,projects=[
            dict(uid='qa',last=1,show=dict(title='Проверка',count=1),
                 episodes={'1':dict(roles=[dict(name='Герой',actor='Тест')])})])
        (profile/'studio.json').write_text(json.dumps(state),encoding='utf-8')
        receipt = profile/'update-pending.txt'
        receipt.write_text('0.0.0', encoding='utf-8')
        si = subprocess.STARTUPINFO()
        si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        si.wShowWindow = subprocess.SW_HIDE
        proc = subprocess.Popen([str(exe)],cwd=tmp,env={**os.environ,"LOCALAPPDATA":tmp},startupinfo=si)
        try:
            check(proc, receipt)
            assert (profile/'ui/cast.js').read_bytes() == (ROOT/'web/cast.js').read_bytes()
        finally:
            for hwnd,c,*_ in rectangles(pid=proc.pid):
                if c=='AniCueStudio2':
                    user.PostMessageW(hwnd,0x0010,0,0)
            try:
                proc.wait(timeout=9)
            except subprocess.TimeoutExpired:
                proc.terminate()
                proc.wait()
        assert proc.returncode==0
        assert json.loads((profile/'studio.json').read_text(encoding='utf-8')) == state
        print("Isolated profile and studio.json intact")

if __name__ == '__main__':
    main()
