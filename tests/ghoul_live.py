"""Live, isolated Windows check. Resolve a saved cast with no URLs and an empty cache."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from window import TARGET, rectangles, user, wait_for

ids = [65636,65637,65638,67130,67131,66564,70247,68389,68405,66561,66562,66563,67128,67129]
roles = [dict(id=i, name=f"Role {i}", actor=f"Actor {i}") for i in ids]
project = dict(uid="ghoul", last=1, show=dict(title="Tokyo Ghoul", aid=10401, count=12),
               episodes={"1": dict(roles=roles, ready=True, cached=True, eid=160686)})
state = dict(version=2, active="ghoul", fetch=True, checkUpdates=False, projects=[project])

with tempfile.TemporaryDirectory(dir=TARGET, prefix="ghoul-", ignore_cleanup_errors=True) as tmp:
    folder = Path(tmp)
    exe = folder/"AniCue.exe"
    release = TARGET/"x86_64-pc-windows-gnu/release"
    shutil.copyfile(release/"anicue.exe",exe)
    shutil.copyfile(release/"WebView2Loader.dll",folder/"WebView2Loader.dll")
    profile = folder/"AniCue2"
    profile.mkdir()
    studio = profile/"studio.json"
    studio.write_text(json.dumps(state),encoding="utf-8")
    def saved():
        return json.loads(studio.read_text(encoding="utf-8"))["projects"][0]["episodes"]["1"]["roles"]
    def cached():
        return [p for p in (profile/"faces").glob("*.img") if p.stat().st_size>1000]
    si = subprocess.STARTUPINFO()
    si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    si.wShowWindow = subprocess.SW_HIDE
    proc = subprocess.Popen([str(exe)],cwd=tmp,env={**os.environ,"LOCALAPPDATA":tmp},startupinfo=si)
    try:
        assert wait_for(lambda: len(cached())==len(ids) and all(r.get("photo") for r in saved()),60), (len(cached()),sum(bool(r.get("photo")) for r in saved()))
        assert all(p.read_bytes().startswith(b"\xff\xd8\xff") for p in cached())
        print("Compiled app, empty profile:",len(cached()),"real JPEGs cached")
    finally:
        for hwnd,c,*_ in rectangles(pid=proc.pid):
            if c=="AniCueStudio2":
                user.PostMessageW(hwnd,0x0010,0,0)
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait()
    assert proc.returncode==0
    assert [(r["id"],r["actor"]) for r in saved()]==[(r["id"],r["actor"]) for r in roles]
    assert saved()[0]["photo"].endswith("/156345.jpg")
    assert saved()[1]["photo"].endswith("/156346.jpg")
    print("14 character IDs and actors preserved. URLs restored from archive.")
