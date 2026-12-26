#![cfg_attr(windows, windows_subsystem = "windows")]
mod block;
mod bundle;
mod data;
#[cfg(windows)]
mod desktop;
#[cfg(windows)]
mod net;
#[cfg(windows)]
mod share_audio;
#[cfg(windows)]
mod shield;
#[cfg(windows)]
mod updates;
#[cfg(windows)]
fn main() {
    desktop::run()
}
#[cfg(not(windows))]
fn main() {
    eprintln!("AniCue Desktop requires Windows 10/11 and WebView2.")
}
