//! Ícone perto do relógio e início junto com o Windows.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle, Emitter, Manager, Wry};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

/// O desinstalador do Tauri apaga este mesmo valor.
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const NOME: &str = "Gamediary";
/// Com esta opção o app abre direto na bandeja.
pub const ESCONDIDO: &str = "--escondido";

/// Os testes usam outro nome para não mexer no início de verdade.
fn valor() -> &'static str {
    if std::env::var_os("GAMEDIARY_CONFIG").is_some() { "Gamediary (teste)" } else { NOME }
}

/// O item do menu, para acompanhar a opção de dentro do app.
struct Inicio(CheckMenuItem<Wry>);

pub fn com_windows() -> bool {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(RUN)
        .and_then(|k| k.get_value::<String, _>(valor()))
        .is_ok()
}

pub fn abrir_com_windows(sim: bool) -> std::io::Result<()> {
    let (k, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(RUN)?;
    if sim {
        let exe = std::env::current_exe()?;
        k.set_value(valor(), &format!("\"{}\" {ESCONDIDO}", exe.display()))
    } else if com_windows() {
        k.delete_value(valor())
    } else {
        Ok(())
    }
}

/// Liga ou desliga e deixa o menu e a tela iguais.
pub fn mudar_inicio(app: &AppHandle, sim: bool) -> std::io::Result<()> {
    let r = abrir_com_windows(sim);
    let agora = com_windows();
    if let Some(i) = app.try_state::<Inicio>() {
        let _ = i.0.set_checked(agora);
    }
    let _ = app.emit("inicio", agora);
    r
}

pub fn criar(app: &App) -> tauri::Result<()> {
    let abrir = MenuItem::with_id(app, "abrir", "Abrir", true, None::<&str>)?;
    let inicio =
        CheckMenuItem::with_id(app, "inicio", "Abrir com o Windows", true, com_windows(), None::<&str>)?;
    let sair = MenuItem::with_id(app, "sair", "Sair", true, None::<&str>)?;
    let linha = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&abrir, &inicio, &linha, &sair])?;
    app.manage(Inicio(inicio));
    let mut icone = TrayIconBuilder::with_id("bandeja")
        .tooltip(NOME)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id().as_ref() {
            "abrir" => crate::mostrar(app),
            "inicio" => {
                let _ = mudar_inicio(app, !com_windows());
            }
            // A página grava o que falta e só então encerra.
            "sair" => {
                let _ = app.emit("sair", ());
            }
            _ => {}
        })
        .on_tray_icon_event(|icone, ev| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = ev
            {
                crate::mostrar(icone.app_handle());
            }
        });
    if let Some(i) = app.default_window_icon() {
        icone = icone.icon(i.clone());
    }
    icone.build(app)?;
    Ok(())
}
