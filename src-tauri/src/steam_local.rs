//! O que a Steam já guarda neste PC: jogos instalados, tempo jogado e o jogo
//! aberto agora. Só leitura, sem conta, sem chave e sem internet.

use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Instalado {
    pub id: u32,
    pub nome: String,
    pub minutos: u32,
    /// Segundos desde 1970; zero quando nunca foi aberto.
    pub ultima: u64,
}

/// Pasta de uma Steam de mentira, para os testes não abrirem jogos.
fn de_mentira() -> Option<PathBuf> {
    std::env::var_os("GAMEDIARY_STEAM").map(PathBuf::from)
}

fn chave() -> Option<RegKey> {
    RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Valve\Steam").ok()
}

/// Número do jogo aberto agora, ou zero.
pub fn rodando() -> u32 {
    if let Some(d) = de_mentira() {
        return fs::read_to_string(d.join("rodando.txt"))
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(0);
    }
    chave().and_then(|k| k.get_value::<u32, _>("RunningAppID").ok()).unwrap_or(0)
}

pub fn simular(id: u32) -> bool {
    de_mentira().is_some_and(|d| fs::write(d.join("rodando.txt"), id.to_string()).is_ok())
}

// ------------------------------------------------------------------------ vdf

#[derive(Debug)]
enum Vdf {
    Texto(String),
    Mapa(Vec<(String, Vdf)>),
}

impl Vdf {
    fn ler(texto: &str) -> Vdf {
        let mut fichas = vec![];
        let mut c = texto.chars();
        while let Some(x) = c.next() {
            match x {
                '{' | '}' => fichas.push((false, x.to_string())),
                '"' => {
                    let mut s = String::new();
                    while let Some(y) = c.next() {
                        match y {
                            '"' => break,
                            '\\' => s.extend(c.next()),
                            y => s.push(y),
                        }
                    }
                    fichas.push((true, s));
                }
                _ => {}
            }
        }
        // Pilha em vez de recursão: um arquivo estragado não derruba o app.
        let mut pilha: Vec<(String, Vec<(String, Vdf)>)> = vec![(String::new(), vec![])];
        let mut nome: Option<String> = None;
        for (texto, s) in fichas {
            match (texto, s.as_str()) {
                (false, "{") => pilha.push((nome.take().unwrap_or_default(), vec![])),
                (false, _) => {
                    nome = None;
                    if pilha.len() > 1 {
                        let (n, v) = pilha.pop().unwrap();
                        pilha.last_mut().unwrap().1.push((n, Vdf::Mapa(v)));
                    }
                }
                (true, _) => match nome.take() {
                    Some(n) => pilha.last_mut().unwrap().1.push((n, Vdf::Texto(s))),
                    None => nome = Some(s),
                },
            }
        }
        while pilha.len() > 1 {
            let (n, v) = pilha.pop().unwrap();
            pilha.last_mut().unwrap().1.push((n, Vdf::Mapa(v)));
        }
        Vdf::Mapa(pilha.pop().unwrap().1)
    }

    fn itens(&self) -> &[(String, Vdf)] {
        match self {
            Vdf::Mapa(v) => v,
            Vdf::Texto(_) => &[],
        }
    }

    fn em(&self, caminho: &[&str]) -> Option<&Vdf> {
        caminho.iter().try_fold(self, |v, p| {
            v.itens().iter().find(|(n, _)| n.eq_ignore_ascii_case(p)).map(|(_, v)| v)
        })
    }

    fn texto(&self, caminho: &[&str]) -> Option<&str> {
        match self.em(caminho)? {
            Vdf::Texto(s) => Some(s),
            Vdf::Mapa(_) => None,
        }
    }
}

fn ler(p: &Path) -> Option<Vdf> {
    fs::read(p).ok().map(|b| Vdf::ler(&String::from_utf8_lossy(&b)))
}

/// Programas que a Steam lista junto com os jogos.
fn eh_jogo(id: u32, nome: &str) -> bool {
    let n = nome.to_lowercase();
    !matches!(id, 228980 | 250820 | 431960 | 365670 | 607380)
        && !["proton ", "steam linux runtime", "soundtrack", "dedicated server", "redistributable", " sdk", "benchmark"]
            .iter()
            .any(|x| n.contains(x))
}

pub fn instalados() -> Vec<Instalado> {
    let raiz = de_mentira().or_else(|| {
        chave().and_then(|k| k.get_value::<String, _>("SteamPath").ok()).map(PathBuf::from)
    });
    raiz.map(|r| instalados_em(&r)).unwrap_or_default()
}

fn instalados_em(raiz: &Path) -> Vec<Instalado> {
    let mut uso: HashMap<u32, (u32, u64)> = HashMap::new();
    // Com mais de uma conta no PC, vale a usada por último.
    let conta = fs::read_dir(raiz.join("userdata"))
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path().join("config/localconfig.vdf"))
        .filter_map(|p| Some((fs::metadata(&p).ok()?.modified().ok()?, p)))
        .max();
    if let Some(v) = conta.and_then(|(_, p)| ler(&p)) {
        let apps = v.em(&["UserLocalConfigStore", "Software", "Valve", "Steam", "apps"]);
        for (id, a) in apps.map(Vdf::itens).unwrap_or_default() {
            let Ok(id) = id.parse() else { continue };
            uso.insert(
                id,
                (
                    a.texto(&["Playtime"]).and_then(|s| s.parse().ok()).unwrap_or(0),
                    a.texto(&["LastPlayed"]).and_then(|s| s.parse().ok()).unwrap_or(0),
                ),
            );
        }
    }

    let mut pastas = vec![raiz.to_path_buf()];
    if let Some(v) = ler(&raiz.join("steamapps/libraryfolders.vdf")) {
        for (_, p) in v.em(&["libraryfolders"]).map(Vdf::itens).unwrap_or_default() {
            pastas.extend(p.texto(&["path"]).map(PathBuf::from));
        }
    }
    let mut jogos: HashMap<u32, Instalado> = HashMap::new();
    for pasta in pastas {
        for e in fs::read_dir(pasta.join("steamapps")).into_iter().flatten().flatten() {
            let arq = e.file_name().to_string_lossy().into_owned();
            if !(arq.starts_with("appmanifest_") && arq.ends_with(".acf")) {
                continue;
            }
            let Some(v) = ler(&e.path()) else { continue };
            let Some(id) = v.texto(&["AppState", "appid"]).and_then(|s| s.parse().ok()) else { continue };
            let nome = v.texto(&["AppState", "name"]).unwrap_or_default();
            if nome.is_empty() || !eh_jogo(id, nome) {
                continue;
            }
            let (minutos, ultima) = uso.get(&id).copied().unwrap_or_default();
            jogos.insert(id, Instalado { id, nome: nome.into(), minutos, ultima });
        }
    }
    let mut v: Vec<_> = jogos.into_values().collect();
    v.sort_by(|a, b| b.ultima.cmp(&a.ultima).then_with(|| a.nome.cmp(&b.nome)));
    v
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn le_a_biblioteca() {
        let t = tempfile::tempdir().unwrap();
        let outro = t.path().join("Outro Disco");
        let grava = |p: PathBuf, s: String| {
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(p, s).unwrap();
        };
        let app = |id: u32, n: &str| {
            format!("\"AppState\"\n{{\n\t\"appid\"\t\t\"{id}\"\n\t\"name\"\t\t\"{n}\"\n}}\n")
        };
        grava(
            t.path().join("steamapps/libraryfolders.vdf"),
            format!(
                "\"libraryfolders\"\n{{\n\"1\"\n{{\n\"path\" \"{}\"\n}}\n}}",
                outro.to_string_lossy().replace('\\', "\\\\")
            ),
        );
        grava(t.path().join("steamapps/appmanifest_10.acf"), app(10, "Um \\\"dois\\\""));
        grava(t.path().join("steamapps/appmanifest_228980.acf"), app(228980, "Steamworks Common Redistributables"));
        grava(outro.join("steamapps/appmanifest_20.acf"), app(20, "Vinte"));
        grava(
            t.path().join("userdata/1/config/localconfig.vdf"),
            "\"UserLocalConfigStore\" { \"Software\" { \"valve\" { \"Steam\" { \"apps\" { \"20\" { \"LastPlayed\" \"99\" \"Playtime\" \"7\" } } } } } }".into(),
        );
        let v = instalados_em(t.path());
        assert_eq!(v.len(), 2);
        assert_eq!(v[0], Instalado { id: 20, nome: "Vinte".into(), minutos: 7, ultima: 99 });
        assert_eq!(v[1].nome, "Um \"dois\"");
    }

    #[test]
    fn arquivo_estragado_nao_derruba() {
        for s in ["", "}}}", "\"a", "{{{", "\"a\" { \"b\"", "\"x\" }"] {
            Vdf::ler(s);
        }
        assert!(instalados_em(Path::new("Z:/nao/existe")).is_empty());
    }
}
