//! O idioma da interface, avisado pela página. O núcleo só precisa dele no que
//! escreve nas notas, na bandeja, nas lojas e na transcrição; os erros a página traduz.

use std::sync::atomic::{AtomicBool, Ordering};

static INGLES: AtomicBool = AtomicBool::new(false);

pub fn mudar(ingles: bool) {
    INGLES.store(ingles, Ordering::Relaxed);
}

pub fn tx<T>(pt: T, en: T) -> T {
    if INGLES.load(Ordering::Relaxed) { en } else { pt }
}
