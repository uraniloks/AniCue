//! Local diagnostic only. Check the same process tree a Windows window
//! capture client would select. Never open a microphone or system mix.
use anyhow::Result;
use std::{
    mem::ManuallyDrop,
    ptr,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use windows::{
    core::{implement, Interface, Ref, HRESULT},
    Win32::{
        Media::Audio::*,
        System::{
            Com::{StructuredStorage::*, *},
            Variant::VT_BLOB,
        },
    },
};

#[implement(IActivateAudioInterfaceCompletionHandler)]
struct Activation(mpsc::Sender<()>);
impl IActivateAudioInterfaceCompletionHandler_Impl for Activation_Impl {
    fn ActivateCompleted(
        &self,
        _: Ref<'_, IActivateAudioInterfaceAsyncOperation>,
    ) -> windows::core::Result<()> {
        let _ = self.0.send(());
        Ok(())
    }
}
const FORMAT: WAVEFORMATEX = WAVEFORMATEX {
    wFormatTag: WAVE_FORMAT_PCM as u16,
    nChannels: 2,
    nSamplesPerSec: 48000,
    nAvgBytesPerSec: 192000,
    nBlockAlign: 4,
    wBitsPerSample: 16,
    cbSize: 0,
};
const CONVERT: u32 = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY;
unsafe fn process_client() -> Result<IAudioClient> {
    let mut params = AUDIOCLIENT_ACTIVATION_PARAMS {
        ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
        Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 {
            ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS {
                TargetProcessId: std::process::id(),
                ProcessLoopbackMode: PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE,
            },
        },
    };
    // Borrow the activation blob for the API call. It is not COM-allocated.
    let prop = ManuallyDrop::new(PROPVARIANT {
        Anonymous: PROPVARIANT_0 {
            Anonymous: ManuallyDrop::new(PROPVARIANT_0_0 {
                vt: VT_BLOB,
                Anonymous: PROPVARIANT_0_0_0 {
                    blob: BLOB {
                        cbSize: size_of_val(&params) as u32,
                        pBlobData: ptr::from_mut(&mut params).cast(),
                    },
                },
                ..Default::default()
            }),
        },
    });
    let (tx, rx) = mpsc::channel();
    let handler: IActivateAudioInterfaceCompletionHandler = Activation(tx).into();
    let op = ActivateAudioInterfaceAsync(
        VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
        &IAudioClient::IID,
        Some(&*prop),
        &handler,
    )?;
    rx.recv_timeout(Duration::from_secs(5))?;
    let (mut result, mut object) = (HRESULT::default(), None);
    op.GetActivateResult(&mut result, &mut object)?;
    result.ok()?;
    Ok(object
        .ok_or_else(|| anyhow::anyhow!("No audio client"))?
        .cast()?)
}

struct Apartment;
impl Drop for Apartment {
    fn drop(&mut self) {
        unsafe { CoUninitialize() }
    }
}

fn has_signal(pcm: &[u8]) -> bool {
    pcm.chunks_exact(2)
        .any(|s| i16::from_le_bytes([s[0], s[1]]).unsigned_abs() > 8)
}

#[test]
fn ignores_dither_and_accepts_both_channels() {
    assert!(!has_signal(&[1, 0, 255, 255, 0, 0, 0, 0]));
    assert!(has_signal(&[0, 0, 0, 128]));
    assert!(has_signal(&[255, 127, 0, 0]));
}

pub fn measure() -> Result<usize> {
    unsafe {
        CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
        let _apartment = Apartment;
        let input = process_client()?;
        input.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            CONVERT | AUDCLNT_STREAMFLAGS_LOOPBACK,
            500000,
            0,
            &FORMAT,
            None,
        )?;
        let capture: IAudioCaptureClient = input.GetService()?;
        input.Start()?;
        let end = Instant::now() + Duration::from_secs(4);
        let mut active = 0;
        while Instant::now() < end {
            thread::sleep(Duration::from_millis(10));
            while capture.GetNextPacketSize()? > 0 {
                let (mut data, mut count, mut flags) = (ptr::null_mut(), 0, 0);
                capture.GetBuffer(&mut data, &mut count, &mut flags, None, None)?;
                if count == 0 {
                    break;
                }
                if !data.is_null()
                    && flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 == 0
                    && has_signal(std::slice::from_raw_parts(data, count as usize * 4))
                {
                    active += count as usize;
                }
                capture.ReleaseBuffer(count)?;
            }
        }
        input.Stop()?;
        Ok(active)
    }
}
