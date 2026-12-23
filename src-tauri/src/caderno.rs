//! O caderno por cima do jogo: uma janela transparente que o atalho abre e fecha. Aberta, ela recebe o mouse e o
//! teclado; fechada, some ou deixa só uma foto na tela, e o clique passa direto para o jogo.

use crate::cofre::Res;
use crate::momento::{monitor, trava};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::Graphics::Dwm::DwmFlush;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowLongPtrW, IsWindow, IsWindowVisible, RemovePropW, SetForegroundWindow, SetPropW,
    SetWindowDisplayAffinity, SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE,
    SWP_SHOWWINDOW, SW_HIDE, WDA_EXCLUDEFROMCAPTURE, WDA_NONE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
};

pub const JANELA: &str = "caderno";
/// A página fecha com uma animação. Se ela travou, o segundo aperto fecha à força.
const PACIENCIA: Duration = Duration::from_millis(1500);

#[derive(Default)]
struct Atual {
    aberto: bool,
    /// Quando o atalho pediu para a página fechar.
    pediu: Option<Instant>,
    /// A janela que estava na frente, para devolver o foco.
    antes: isize,
}

#[derive(Default)]
pub struct Caderno {
    atual: Mutex<Atual>,
    criando: Mutex<()>,
}

fn janela(app: &AppHandle) -> Option<HWND> {
    app.get_webview_window(JANELA).and_then(|w| w.hwnd().ok()).map(|h| h.0 as HWND)
}

/// Com o clique passando, a janela também não pode parecer um programa em tela cheia, que esconderia a barra de tarefas.
fn atravessar(h: HWND, sim: bool) {
    // SAFETY: a janela é nossa.
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        let t = WS_EX_TRANSPARENT as isize;
        SetWindowLongPtrW(h, GWL_EXSTYLE, if sim { ex | t } else { ex & !t });
        let nome = windows_sys::w!("NonRudeHWND");
        if sim {
            SetPropW(h, nome, 1 as _);
        } else {
            RemovePropW(h, nome);
        }
    }
}

pub fn preparar(app: &AppHandle) -> Res<WebviewWindow> {
    let estado = app.state::<Caderno>();
    let _um = trava(&estado.criando);
    if let Some(w) = app.get_webview_window(JANELA) {
        return Ok(w);
    }
    let falha = |e: tauri::Error| format!("Não consegui abrir o caderno: {e}");
    let w = WebviewWindowBuilder::new(app, JANELA, WebviewUrl::App("index.html".into()))
        .title("Gamediary")
        .visible(false)
        .transparent(true)
        .decorations(false)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .build()
        .map_err(falha)?;
    w.set_ignore_cursor_events(true).map_err(falha)?;
    let h = w.hwnd().map_err(falha)?.0 as HWND;
    // SAFETY: a janela é nossa e acabou de ser criada. Assim ela fica fora do Alt Tab.
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW as isize) & !(WS_EX_APPWINDOW as isize));
    }
    atravessar(h, true);
    Ok(w)
}

/// O atalho: abre ou, já aberto, pede para a página fechar.
pub fn apertou(app: &AppHandle) {
    let estado = app.state::<Caderno>();
    let travou = {
        let mut a = trava(&estado.atual);
        if a.aberto {
            let travou = a.pediu.is_some_and(|p| p.elapsed() > PACIENCIA);
            a.pediu.get_or_insert_with(Instant::now);
            Some(travou)
        } else {
            None
        }
    };
    match travou {
        Some(true) => fechar(app, true),
        Some(false) => {
            let _ = app.emit_to(JANELA, "caderno-fechar", ());
        }
        None => {
            if let Err(e) = abrir(app) {
                eprintln!("caderno: {e}");
                let _ = app.emit_to("main", "momento-falhou", e);
            }
        }
    }
}

fn abrir(app: &AppHandle) -> Res<()> {
    let r = monitor()?;
    // SAFETY: só leitura.
    let antes = unsafe { GetForegroundWindow() };
    let w = preparar(app)?;
    let h = w.hwnd().map_err(|e| format!("Não consegui abrir o caderno: {e}"))?.0 as HWND;
    {
        let estado = app.state::<Caderno>();
        let mut a = trava(&estado.atual);
        if antes != h {
            a.antes = antes as isize;
        }
        a.aberto = true;
        a.pediu = None;
    }
    atravessar(h, false);
    // SAFETY: a janela é nossa. O atalho dá ao app o direito de vir para a frente.
    unsafe {
        SetWindowPos(
            h, HWND_TOPMOST, r.left, r.top, r.right - r.left, r.bottom - r.top,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
        SetForegroundWindow(h);
    }
    let _ = AsRef::<tauri::Webview>::as_ref(&w).set_focus();
    // Se a página ainda está abrindo, ela mesma pergunta quando ficar pronta.
    let _ = app.emit_to(JANELA, "caderno", ());
    Ok(())
}

pub fn aberto(app: &AppHandle) -> bool {
    trava(&app.state::<Caderno>().atual).aberto
}

/// Devolve o mouse e o teclado ao jogo na hora. A janela só some depois da animação, e não some com uma foto presa.
pub fn fechar(app: &AppHandle, sumir: bool) {
    let Some(h) = janela(app) else { return };
    let antes = {
        let estado = app.state::<Caderno>();
        let mut a = trava(&estado.atual);
        a.aberto = false;
        a.pediu = None;
        std::mem::take(&mut a.antes) as HWND
    };
    atravessar(h, true);
    // SAFETY: a janela é nossa, e a de antes é conferida. Quem já foi para outro programa fica nele.
    unsafe {
        if !antes.is_null() && GetForegroundWindow() == h && IsWindow(antes) != 0 {
            SetForegroundWindow(antes);
        }
        if sumir {
            ShowWindow(h, SW_HIDE);
        }
    }
}

/// Some depois da animação, a não ser que tenha sido aberto de novo.
pub fn sumir(app: &AppHandle) {
    let estado = app.state::<Caderno>();
    let a = trava(&estado.atual);
    if let (false, Some(h)) = (a.aberto, janela(app)) {
        // SAFETY: a janela é nossa.
        unsafe { ShowWindow(h, SW_HIDE) };
    }
}

/// Roda com o caderno fora das capturas: ele continua na tela, mas o print sai só com o jogo.
pub fn fora_do_print<T>(app: &AppHandle, f: impl FnOnce() -> T) -> T {
    // SAFETY: a janela é nossa. A troca só vale depois que o Windows monta a próxima imagem da tela.
    unsafe {
        let h = janela(app).filter(|h| IsWindowVisible(*h) != 0);
        if let Some(h) = h {
            if SetWindowDisplayAffinity(h, WDA_EXCLUDEFROMCAPTURE) != 0 {
                DwmFlush();
                DwmFlush();
            }
        }
        let v = f();
        if let Some(h) = h {
            SetWindowDisplayAffinity(h, WDA_NONE);
        }
        v
    }
}
