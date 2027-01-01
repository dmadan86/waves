//! A small C interface over TinyASR for the app: load one language pack, listen
//! to one sentence at a time, and read back the text so far.
//!
//! TinyASR's own C interface is not used because it cannot take name hints as a
//! list, and names are what a bill gets wrong most.
//!
//! One engine is used from one thread at a time; the caller (the Android module)
//! keeps every call on a single worker thread.
//!
//! A panic never leaves this file: it reads as "no answer", the sentence is
//! dropped, and the app goes back to the phone's own recogniser.

use std::ffi::{CStr, c_char};
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::time::Instant;

use tinyasr::{DEFAULT_CONTEXT_SCORE, Event, Models, Options, Session, Word};

/// Between the settled words and the ones that may still change. Never appears
/// in speech text.
const SEPARATOR: char = '\u{1f}';

pub struct Engine {
    // Before `models`, so that it is dropped first: it borrows them.
    session: Option<Session<'static>>,
    settled: Vec<Word>,
    open: Vec<Word>,
    out: Vec<u8>,
    models: Box<Models>,
}

fn join(words: &[Word], text: &mut String) {
    for word in words {
        if !word.join && !text.is_empty() && !text.ends_with(SEPARATOR) {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
}

impl Engine {
    fn take(&mut self, events: Vec<Event>) {
        for event in events {
            match event {
                Event::Commit(words) => {
                    self.settled.extend(words);
                    self.open.clear();
                }
                Event::Replace(words) => {
                    self.settled = words;
                    self.open.clear();
                }
                Event::Partial { open, tail } => {
                    self.open = open;
                    self.open.extend(tail);
                }
                Event::Eou { .. } => {}
            }
        }
    }

    /// The text as "settled SEPARATOR open", NUL-terminated, valid until the next call.
    fn text(&mut self) -> *const c_char {
        let mut text = String::new();
        join(&self.settled, &mut text);
        text.push(SEPARATOR);
        join(&self.open, &mut text);
        self.out.clear();
        self.out.extend(text.bytes().filter(|b| *b != 0));
        self.out.push(0);
        self.out.as_ptr() as *const c_char
    }
}

/// Run `work`; None when it panicked. Callers drop whatever it was working on.
fn guarded<T>(work: impl FnOnce() -> T) -> Option<T> {
    catch_unwind(AssertUnwindSafe(work)).ok()
}

/// # Safety: `p` is null or a NUL-terminated string.
unsafe fn text<'a>(p: *const c_char) -> &'a str {
    if p.is_null() {
        return "";
    }
    unsafe { CStr::from_ptr(p) }.to_str().unwrap_or("")
}

/// Load a language pack and the voice detector from disk; null when either is
/// missing, damaged, or made for another version.
///
/// # Safety: both paths are null or NUL-terminated strings.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn waves_listen_load(
    pack: *const c_char,
    vad: *const c_char,
    threads: u32,
) -> *mut Engine {
    let (pack, vad) = unsafe { (text(pack), text(vad)) };
    let Some(Ok(mut models)) = guarded(|| Models::load_file(pack, vad)) else {
        return std::ptr::null_mut();
    };
    models.set_threads(threads.max(1) as usize);
    Box::into_raw(Box::new(Engine {
        session: None,
        settled: Vec::new(),
        open: Vec::new(),
        out: Vec::new(),
        models: Box::new(models),
    }))
}

/// Start a sentence in `lang`. `hints` are names to expect, one per line. Returns
/// 1, or 0 when the pack does not hold that language. Ends any sentence in progress.
///
/// # Safety: `engine` came from `waves_listen_load`; the strings are null or NUL-terminated.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn waves_listen_start(
    engine: *mut Engine,
    lang: *const c_char,
    hints: *const c_char,
) -> i32 {
    let Some(engine) = (unsafe { engine.as_mut() }) else {
        return 0;
    };
    let (lang, hints) = unsafe { (text(lang), text(hints)) };
    engine.session = None;
    engine.settled.clear();
    engine.open.clear();
    // SAFETY: the models are boxed, never moved or changed while a session lives,
    // and outlive it (`session` is cleared here and dropped before `models`).
    let models: &'static Models = unsafe { &*(engine.models.as_ref() as *const Models) };
    let began = Instant::now();
    let options = Options {
        clock: Some(Box::new(move || began.elapsed().as_secs_f64())),
        ..Default::default()
    };
    let hints: Vec<&str> = hints.lines().map(str::trim).filter(|h| !h.is_empty()).collect();
    engine.session = guarded(|| {
        let mut session = Session::new(models, lang, options).ok()?;
        if !hints.is_empty() {
            session.set_context_phrases(&hints, DEFAULT_CONTEXT_SCORE);
        }
        Some(session)
    })
    .flatten();
    i32::from(engine.session.is_some())
}

/// Hear `n` more samples (16 kHz mono, 16-bit) and return the text so far; null
/// when no sentence is open.
///
/// # Safety: `engine` came from `waves_listen_load`; `pcm` points to `n` samples.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn waves_listen_push(
    engine: *mut Engine,
    pcm: *const i16,
    n: usize,
) -> *const c_char {
    let Some(engine) = (unsafe { engine.as_mut() }) else {
        return std::ptr::null();
    };
    let Some(mut session) = engine.session.take() else {
        return std::ptr::null();
    };
    let samples: Vec<f32> = if pcm.is_null() {
        Vec::new()
    } else {
        unsafe { std::slice::from_raw_parts(pcm, n) }.iter().map(|s| *s as f32 / 32768.0).collect()
    };
    let Some((events, session)) = guarded(move || (session.push(&samples), session)) else {
        return std::ptr::null();
    };
    engine.session = Some(session);
    engine.take(events);
    engine.text()
}

/// End the sentence and return its final text; null when none was open.
///
/// # Safety: `engine` came from `waves_listen_load`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn waves_listen_finish(engine: *mut Engine) -> *const c_char {
    let Some(engine) = (unsafe { engine.as_mut() }) else {
        return std::ptr::null();
    };
    let Some(mut session) = engine.session.take() else {
        return std::ptr::null();
    };
    let Some(events) = guarded(move || session.finish()) else {
        return std::ptr::null();
    };
    engine.take(events);
    engine.text()
}

/// Free the pack. The engine must not be used again.
///
/// # Safety: `engine` is null or came from `waves_listen_load`, and is freed once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn waves_listen_free(engine: *mut Engine) {
    if !engine.is_null() {
        drop(unsafe { Box::from_raw(engine) });
    }
}
