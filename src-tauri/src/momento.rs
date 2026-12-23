//! O print com a voz por cima: o atalho congela a tela, e uma janela transparente
//! mostra a foto voando para o microfone. Ela nunca pega o foco nem o mouse do jogo.

use crate::cofre::Res;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::webview::{PermissionKind, PermissionResponse};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{LPARAM, RECT};
use windows_sys::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, EnumDisplayDevicesW, EnumDisplayMonitors,
    GdiFlush, GetDC, GetMonitorInfoW, MonitorFromWindow, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
    DIB_RGB_COLORS, DISPLAY_DEVICEW, HDC, HMONITOR, MONITORINFO, MONITORINFOEXW, MONITOR_DEFAULTTOPRIMARY, SRCCOPY,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetForegroundWindow, GetWindowLongPtrW, SetPropW, SetWindowLongPtrW, SetWindowPos, ShowWindow,
    EDD_GET_DEVICE_INTERFACE_NAME, GWL_EXSTYLE, HWND_TOPMOST, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_HIDE, WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
};

pub const JANELA: &str = "momento";
/// A gravação vai até 5 minutos. Passou disso, a página travou e o atalho volta a valer.
const LIMITE: Duration = Duration::from_secs(330);
const CABECALHO: usize = 54;

/// A tela num instante, já como um arquivo BMP: a página abre sem ninguém comprimir nada.
pub struct Quadro {
    bmp: Vec<u8>,
    largura: u32,
    altura: u32,
}

#[derive(Default)]
struct Atual {
    desde: Option<Instant>,
    quadro: Option<Arc<Quadro>>,
    /// A página ainda não buscou este quadro.
    novo: bool,
    /// Em vez de um print, uma pergunta para a página mostrar.
    pergunta: Option<String>,
}

#[derive(Default)]
pub struct Momento {
    atual: Mutex<Atual>,
    /// Duas chamadas juntas não podem criar a janela duas vezes.
    criando: Mutex<()>,
    /// O `id` da tela escolhida para o print. Vazio: a tela em que o jogo está.
    tela: Mutex<String>,
}

pub fn trava<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// O monitor de quem está na frente, que é onde o jogo está.
pub fn monitor() -> Res<RECT> {
    // SAFETY: só leitura, com o tamanho que o Windows pede em `cbSize`.
    unsafe {
        let mut i: MONITORINFO = std::mem::zeroed();
        i.cbSize = size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(MonitorFromWindow(GetForegroundWindow(), MONITOR_DEFAULTTOPRIMARY), &mut i) == 0 {
            return Err("Não consegui tirar o print".into());
        }
        Ok(i.rcMonitor)
    }
}

#[derive(serde::Serialize)]
pub struct Tela {
    /// O nome do aparelho no Windows, que continua o mesmo depois de reiniciar.
    id: String,
    largura: i32,
    altura: i32,
    principal: bool,
    #[serde(skip)]
    area: RECT,
}

/// As telas ligadas agora, da esquerda para a direita.
pub fn telas() -> Vec<Tela> {
    const PRINCIPAL: u32 = 1; // MONITORINFOF_PRIMARY
    unsafe extern "system" fn juntar(m: HMONITOR, _: HDC, _: *mut RECT, lista: LPARAM) -> BOOL {
        // SAFETY: `lista` é o Vec de `telas`, vivo e só nosso durante a chamada.
        unsafe { (*(lista as *mut Vec<HMONITOR>)).push(m) };
        1
    }
    let texto = |t: &[u16]| String::from_utf16_lossy(&t[..t.iter().position(|c| *c == 0).unwrap_or(t.len())]);
    let mut achados: Vec<HMONITOR> = vec![];
    // SAFETY: o Windows chama `juntar` só até a função voltar.
    unsafe { EnumDisplayMonitors(std::ptr::null_mut(), std::ptr::null(), Some(juntar), &mut achados as *mut _ as LPARAM) };
    let mut v: Vec<Tela> = achados
        .into_iter()
        .filter_map(|m| {
            // SAFETY: só leitura, com o tamanho de cada estrutura no campo que o Windows pede.
            unsafe {
                let mut i: MONITORINFOEXW = std::mem::zeroed();
                i.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
                if GetMonitorInfoW(m, &mut i as *mut _ as *mut MONITORINFO) == 0 {
                    return None;
                }
                let mut d: DISPLAY_DEVICEW = std::mem::zeroed();
                d.cb = size_of::<DISPLAY_DEVICEW>() as u32;
                let deu = EnumDisplayDevicesW(i.szDevice.as_ptr(), 0, &mut d, EDD_GET_DEVICE_INTERFACE_NAME) != 0;
                let id = if deu && d.DeviceID[0] != 0 { texto(&d.DeviceID) } else { texto(&i.szDevice) };
                let area = i.monitorInfo.rcMonitor;
                Some(Tela {
                    id,
                    largura: area.right - area.left,
                    altura: area.bottom - area.top,
                    principal: i.monitorInfo.dwFlags & PRINCIPAL != 0,
                    area,
                })
            }
        })
        .collect();
    v.sort_by_key(|t| (t.area.left, t.area.top));
    v
}

pub fn mudar_tela(app: &AppHandle, id: String) {
    *trava(&app.state::<Momento>().tela) = id;
}

/// A tela do print: a escolhida ou, sem escolha ou com ela desligada, a do jogo.
fn do_print(app: &AppHandle) -> Res<RECT> {
    let id = trava(&app.state::<Momento>().tela).clone();
    let escolhida = if id.is_empty() { None } else { telas().into_iter().find(|t| t.id == id) };
    escolhida.map_or_else(monitor, |t| Ok(t.area))
}

fn cabecalho(largura: u32, altura: u32) -> Vec<u8> {
    let pixels = largura * altura * 4;
    let mut b = Vec::with_capacity(CABECALHO + pixels as usize);
    b.extend(b"BM");
    b.extend((CABECALHO as u32 + pixels).to_le_bytes());
    b.extend([0; 4]);
    b.extend((CABECALHO as u32).to_le_bytes());
    b.extend(40u32.to_le_bytes());
    b.extend((largura as i32).to_le_bytes());
    // Negativa: a primeira linha é a de cima.
    b.extend((-(altura as i32)).to_le_bytes());
    b.extend(1u16.to_le_bytes());
    b.extend(32u16.to_le_bytes());
    b.extend([0; 24]);
    b
}

/// Copia o que está na tela, como a tecla Print Screen. Não toca no processo do jogo.
fn capturar(r: &RECT) -> Res<Quadro> {
    let (w, h) = (r.right - r.left, r.bottom - r.top);
    if w <= 0 || h <= 0 {
        return Err("Não consegui tirar o print".into());
    }
    let mut bmp = cabecalho(w as u32, h as u32);
    // SAFETY: `pixels` aponta para w*h*4 bytes do bitmap, vivo até o DeleteObject; tudo é solto no fim.
    let deu = unsafe {
        let tela = GetDC(std::ptr::null_mut());
        let memoria = CreateCompatibleDC(tela);
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h;
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB;
        let mut pixels = std::ptr::null_mut();
        let mapa = CreateDIBSection(memoria, &info, DIB_RGB_COLORS, &mut pixels, std::ptr::null_mut(), 0);
        let mut deu = false;
        if !mapa.is_null() && !pixels.is_null() {
            let antes = SelectObject(memoria, mapa);
            deu = BitBlt(memoria, 0, 0, w, h, tela, r.left, r.top, SRCCOPY) != 0;
            GdiFlush();
            if deu {
                bmp.extend_from_slice(std::slice::from_raw_parts(pixels as *const u8, (w * h * 4) as usize));
            }
            SelectObject(memoria, antes);
        }
        if !mapa.is_null() {
            DeleteObject(mapa);
        }
        DeleteDC(memoria);
        ReleaseDC(std::ptr::null_mut(), tela);
        deu
    };
    if !deu {
        return Err("Não consegui tirar o print".into());
    }
    Ok(Quadro { bmp, largura: w as u32, altura: h as u32 })
}

impl Quadro {
    /// Alguns jogos em tela cheia exclusiva não deixam ninguém ver a imagem.
    fn preto(&self) -> bool {
        self.bmp[CABECALHO..].as_chunks::<4>().0.iter().all(|p| p[0] < 3 && p[1] < 3 && p[2] < 3)
    }

    fn jpeg(&self) -> Res<Vec<u8>> {
        let rgb: Vec<u8> = self.bmp[CABECALHO..].as_chunks::<4>().0.iter().flat_map(|p| [p[2], p[1], p[0]]).collect();
        let mut v = vec![];
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut v, 92)
            .encode(&rgb, self.largura, self.altura, image::ExtendedColorType::Rgb8)
            .map_err(|e| format!("Não consegui guardar o print: {e}"))?;
        Ok(v)
    }
}

/// Deixa a janela pronta, escondida, para o próximo print não esperar por ela.
pub fn preparar(app: &AppHandle) -> Res<WebviewWindow> {
    let estado = app.state::<Momento>();
    let _um = trava(&estado.criando);
    if let Some(w) = app.get_webview_window(JANELA) {
        return Ok(w);
    }
    let falha = |e: tauri::Error| format!("Não consegui abrir a janela do print: {e}");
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
        .focusable(false)
        // Quem apertou o atalho pediu para falar; a pergunta do navegador ficaria presa atrás do jogo.
        .on_permission_request(|_, tipo| match tipo {
            PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        .build()
        .map_err(falha)?;
    // O clique passa direto para o jogo.
    w.set_ignore_cursor_events(true).map_err(falha)?;
    let h = w.hwnd().map_err(falha)?.0;
    // SAFETY: a janela é nossa e acabou de ser criada. Assim ela fica fora do Alt Tab, e o Windows não a
    // confunde com um programa em tela cheia, que mandaria a barra de tarefas para trás.
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, (ex | WS_EX_TOOLWINDOW as isize) & !(WS_EX_APPWINDOW as isize));
        SetPropW(h, windows_sys::w!("NonRudeHWND"), 1 as _);
    }
    Ok(w)
}

/// O atalho: tira o print ou, com a gravação aberta, guarda.
pub fn apertou(app: &AppHandle) {
    let estado = app.state::<Momento>();
    {
        let mut a = trava(&estado.atual);
        if a.desde.is_some_and(|d| d.elapsed() < LIMITE) {
            let _ = app.emit_to(JANELA, "momento-parar", ());
            return;
        }
        a.desde = Some(Instant::now());
    }
    if let Err(e) = tirar(app) {
        eprintln!("print: {e}");
        fim(app);
        let _ = app.emit_to("main", "momento-falhou", e);
    }
}

fn tirar(app: &AppHandle) -> Res<()> {
    let r = do_print(app)?;
    let q = crate::caderno::fora_do_print(app, || capturar(&r))?;
    {
        let estado = app.state::<Momento>();
        let mut a = trava(&estado.atual);
        a.quadro = Some(Arc::new(q));
        a.novo = true;
    }
    abrir(app, &r)
}

/// Mostra uma pergunta por cima do jogo, que o atalho responde. Devolve se deu: um print em andamento vem antes.
pub fn perguntar(app: &AppHandle, pergunta: String) -> Res<bool> {
    {
        let estado = app.state::<Momento>();
        let mut a = trava(&estado.atual);
        if a.desde.is_some_and(|d| d.elapsed() < LIMITE) {
            return Ok(false);
        }
        *a = Atual { desde: Some(Instant::now()), pergunta: Some(pergunta), ..Default::default() };
    }
    monitor().and_then(|r| abrir(app, &r)).inspect_err(|_| fim(app)).map(|_| true)
}

/// A pergunta à espera, uma vez só.
pub fn pergunta(app: &AppHandle) -> Option<String> {
    trava(&app.state::<Momento>().atual).pergunta.take()
}

fn abrir(app: &AppHandle, r: &RECT) -> Res<()> {
    let w = preparar(app)?;
    let h = w.hwnd().map_err(|e| format!("Não consegui abrir a janela do print: {e}"))?.0;
    // SAFETY: a janela é nossa. Mostrar pelo Tauri tiraria o foco do jogo.
    unsafe {
        SetWindowPos(
            h, HWND_TOPMOST, r.left, r.top, r.right - r.left, r.bottom - r.top,
            SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
    }
    // Se a página ainda está abrindo, ela mesma busca o quadro quando ficar pronta.
    let _ = app.emit_to(JANELA, "momento", ());
    Ok(())
}

/// O quadro que acabou de ser tirado, uma vez só. Vazio: não há. Um byte: a imagem veio preta.
pub fn quadro(app: &AppHandle) -> Vec<u8> {
    let estado = app.state::<Momento>();
    let q = {
        let mut a = trava(&estado.atual);
        if !std::mem::take(&mut a.novo) {
            return vec![];
        }
        a.quadro.clone()
    };
    match q {
        Some(q) if q.preto() => vec![0],
        Some(q) => q.bmp.clone(),
        None => vec![],
    }
}

pub fn jpeg(app: &AppHandle) -> Res<Vec<u8>> {
    let q = trava(&app.state::<Momento>().atual).quadro.clone();
    q.ok_or("Não consegui tirar o print")?.jpeg()
}

/// Some com a janela e libera o atalho para o próximo.
pub fn fim(app: &AppHandle) {
    if let Some(h) = app.get_webview_window(JANELA).and_then(|w| w.hwnd().ok()) {
        // SAFETY: a janela é nossa.
        unsafe { ShowWindow(h.0, SW_HIDE) };
    }
    *trava(&app.state::<Momento>().atual) = Atual::default();
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn telas_com_id_e_tamanho() {
        let v = telas();
        for (n, t) in v.iter().enumerate() {
            assert!(!t.id.is_empty() && t.largura > 0 && t.altura > 0);
            assert!(v[..n].iter().all(|o| o.id != t.id), "id repetido: {}", t.id);
        }
        assert!(v.is_empty() || v.iter().filter(|t| t.principal).count() == 1);
    }

    #[test]
    fn quadro_vira_bmp_e_jpeg() {
        let mut bmp = cabecalho(16, 8);
        assert_eq!(bmp.len(), CABECALHO);
        // Vermelho, na ordem do Windows: azul, verde, vermelho.
        bmp.extend([0, 0, 255, 0].repeat(16 * 8));
        let q = Quadro { bmp, largura: 16, altura: 8 };
        assert!(!q.preto());
        let i = image::load_from_memory(&q.jpeg().unwrap()).unwrap().to_rgb8();
        assert_eq!(i.dimensions(), (16, 8));
        let p = i.get_pixel(8, 4).0;
        assert!(p[0] > 240 && p[1] < 15 && p[2] < 15, "{p:?}");
        let mut bmp = cabecalho(4, 4);
        bmp.extend([0, 0, 0, 255].repeat(16));
        assert!(Quadro { bmp, largura: 4, altura: 4 }.preto());
    }
}
