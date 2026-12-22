//! Jogos de fora da Steam. Lê só os nomes dos programas abertos, como o Gerenciador de Tarefas:
//! nunca abre nem toca no processo do jogo, para não incomodar nenhum antitrapaça.

use serde::Serialize;
use std::collections::HashMap;
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{CloseHandle, HWND, INVALID_HANDLE_VALUE, LPARAM};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
};

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Janela {
    pub programa: String,
    pub titulo: String,
}

/// Nunca são jogo, nem se alguém escrever o nome na ficha.
const NAO_JOGO: &[&str] = &[
    "applicationframehost", "battle.net", "brave", "chrome", "claude", "cmd", "code", "discord", "eadesktop",
    "epicgameslauncher", "epicwebhelper", "explorer", "firefox", "galaxyclient", "gamediary", "java", "javaw", "msedge",
    "msedgewebview2", "notepad", "nvidia app", "nvidia overlay", "obs64", "obsidian", "opera", "powershell", "python",
    "riot client", "riotclientservices", "riotclientux", "rockstar-launcher", "searchhost", "shellexperiencehost", "spotify",
    "startmenuexperiencehost", "steam", "steamwebhelper", "systemsettings", "taskmgr", "telegram", "textinputhost",
    "ubisoftconnect", "upc", "video.ui", "vlc", "whatsapp", "whatsapp.root", "windowsterminal", "xboxpcapp",
];

fn pode_ser_jogo(programa: &str) -> bool {
    let n = programa.to_lowercase();
    n.strip_suffix(".exe").is_some_and(|n| !n.is_empty() && !NAO_JOGO.contains(&n))
}

/// Programas de mentira, um `programa|título` por linha, para os testes.
fn de_mentira() -> Option<Vec<Janela>> {
    let d = std::env::var_os("GAMEDIARY_STEAM")?;
    let t = std::fs::read_to_string(std::path::Path::new(&d).join("programas.txt")).unwrap_or_default();
    Some(
        t.lines()
            .filter_map(|l| l.split_once('|'))
            .map(|(p, t)| Janela { programa: p.into(), titulo: t.into() })
            .collect(),
    )
}

fn texto(s: &[u16]) -> String {
    String::from_utf16_lossy(&s[..s.iter().position(|&c| c == 0).unwrap_or(s.len())])
}

/// Número e nome de cada programa aberto.
fn processos() -> HashMap<u32, String> {
    let mut m = HashMap::new();
    // SAFETY: a lista é fechada no fim, e `e` tem o tamanho que o Windows pede.
    unsafe {
        let lista = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if lista == INVALID_HANDLE_VALUE {
            return m;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut tem = Process32FirstW(lista, &mut e);
        while tem != 0 {
            m.insert(e.th32ProcessID, texto(&e.szExeFile));
            tem = Process32NextW(lista, &mut e);
        }
        CloseHandle(lista);
    }
    m
}

/// Dos programas pedidos, quais estão abertos agora.
pub fn abertos(pedidos: &[String]) -> Vec<String> {
    if pedidos.is_empty() {
        return vec![];
    }
    let nomes: Vec<String> = match de_mentira() {
        Some(l) => l.into_iter().map(|j| j.programa).collect(),
        None => processos().into_values().collect(),
    };
    pedidos
        .iter()
        .filter(|p| pode_ser_jogo(p) && nomes.iter().any(|n| n.eq_ignore_ascii_case(p)))
        .cloned()
        .collect()
}

/// Programas com janela, para a pessoa dizer qual deles é o jogo.
pub fn janelas() -> Vec<Janela> {
    unsafe extern "system" fn junta(w: HWND, l: LPARAM) -> BOOL {
        // SAFETY: `l` é o vetor de `janelas`, vivo durante toda a chamada.
        unsafe {
            if IsWindowVisible(w) != 0 {
                let mut t = [0u16; 200];
                let mut id = 0;
                GetWindowThreadProcessId(w, &mut id);
                if GetWindowTextW(w, t.as_mut_ptr(), t.len() as i32) > 0 {
                    (*(l as *mut Vec<(u32, String)>)).push((id, texto(&t)));
                }
            }
        }
        1
    }
    let lista = de_mentira().unwrap_or_else(|| {
        let mut v: Vec<(u32, String)> = vec![];
        // SAFETY: `junta` só usa o vetor enquanto EnumWindows roda.
        unsafe { EnumWindows(Some(junta), &mut v as *mut _ as LPARAM) };
        let nomes = processos();
        v.into_iter().filter_map(|(id, titulo)| Some(Janela { programa: nomes.get(&id)?.clone(), titulo })).collect()
    });
    let mut unicas: Vec<Janela> = vec![];
    for j in lista {
        if pode_ser_jogo(&j.programa) && !unicas.iter().any(|x| x.programa.eq_ignore_ascii_case(&j.programa)) {
            unicas.push(j);
        }
    }
    unicas
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn ve_o_proprio_teste_aberto() {
        let eu = std::env::current_exe().unwrap().file_name().unwrap().to_string_lossy().into_owned();
        assert!(processos().values().any(|n| n.eq_ignore_ascii_case(&eu)));
        assert_eq!(abertos(&[eu.to_uppercase().replace(".EXE", ".exe"), "nao-existe-mesmo.exe".into()]).len(), 1);
        // Está aberto em todo Windows, mas nunca é jogo.
        assert!(abertos(&["explorer.exe".into()]).is_empty());
        assert!(janelas().iter().all(|j| pode_ser_jogo(&j.programa)));
    }

    #[test]
    fn so_o_que_pode_ser_jogo() {
        for p in ["Discord.exe", "chrome.EXE", "RiotClientServices.exe", "javaw.exe", ".exe", "semfim"] {
            assert!(!pode_ser_jogo(p), "{p}");
        }
        assert!(pode_ser_jogo("VALORANT-Win64-Shipping.exe"));
    }
}
