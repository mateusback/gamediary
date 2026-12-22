//! Prévia de um link colado na nota. Só acessa o site quando a pessoa cola ou pede;
//! o resultado fica no diário, em `Previas`, e depois vale sem internet.

use crate::cofre::{gravar, Res};
use base64::Engine;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::Url;
use ureq::unversioned::resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{DefaultConnector, NextTimeout};
use ureq::ResponseExt;

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Previa {
    pub url: String,
    pub titulo: String,
    pub site: String,
    /// JPEG pequeno, pronto para a tela (`data:`).
    pub imagem: Option<String>,
    pub video: bool,
}

fn arquivo(raiz: &Path, url: &str) -> PathBuf {
    let h: String = Sha256::digest(url.as_bytes()).iter().take(16).map(|b| format!("{b:02x}")).collect();
    raiz.join("Previas").join(format!("{h}.json"))
}

/// Só o que já está guardado, sem internet.
pub fn guardada(raiz: &Path, url: &str) -> Option<Previa> {
    serde_json::from_slice(&std::fs::read(arquivo(raiz, url)).ok()?).ok()
}

pub fn esquecer(raiz: &Path, url: &str) -> Res<()> {
    match std::fs::remove_file(arquivo(raiz, url)) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("Não consegui tirar a prévia: {e}")),
        _ => Ok(()),
    }
}

pub fn buscar(raiz: &Path, url: &str) -> Res<Previa> {
    if let Some(p) = guardada(raiz, url) {
        return Ok(p);
    }
    let u = Url::parse(url).map_err(|_| "Esse link não é válido")?;
    let p = do_youtube(&u).map_or_else(|| da_pagina(&u), Ok)?;
    gravar(&arquivo(raiz, url), &serde_json::to_vec(&p).map_err(|e| e.to_string())?)?;
    Ok(p)
}

// ---------------------------------------------------------------------- rede

/// Um link, um redirecionamento ou a imagem de um site não podem alcançar o próprio PC nem a rede de casa.
#[derive(Debug, Default)]
struct SoInternet(DefaultResolver);

fn de_casa(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, ..] = v.octets();
            v.is_private() || v.is_loopback() || v.is_link_local() || v.is_multicast() || v.is_broadcast()
                || a == 0 || (a == 100 && (64..128).contains(&b))
        }
        IpAddr::V6(v) => match v.to_ipv4_mapped() {
            Some(v4) => de_casa(v4.into()),
            None => {
                let s = v.segments()[0];
                v.is_loopback() || v.is_unspecified() || v.is_multicast() || s & 0xfe00 == 0xfc00 || s & 0xffc0 == 0xfe80
            }
        },
    }
}

impl Resolver for SoInternet {
    fn resolve(
        &self,
        uri: &ureq::http::Uri,
        config: &ureq::config::Config,
        prazo: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, ureq::Error> {
        let l = self.0.resolve(uri, config, prazo)?;
        // O teste usa um site de mentira neste PC.
        if std::env::var_os("GAMEDIARY_CONFIG").is_none() && l.iter().any(|a| de_casa(a.ip())) {
            return Err(ureq::Error::HostNotFound);
        }
        Ok(l)
    }
}

/// Os primeiros `max` bytes, o tipo e o endereço final.
fn baixar(url: &str, max: u64) -> Option<(Vec<u8>, String, String)> {
    let cfg = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(10)))
        .user_agent("Mozilla/5.0 (compatible; LinkPreview/1.0)")
        .build();
    let mut r = ureq::Agent::with_parts(cfg, DefaultConnector::default(), SoInternet::default())
        .get(url)
        .header("accept", "text/html,application/xhtml+xml,image/*,*/*;q=0.8")
        .header("accept-language", crate::idioma::tx("pt-BR,pt;q=0.9,en;q=0.7", "en-US,en;q=0.9"))
        .call()
        .ok()?;
    let tipo = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_lowercase();
    let fim = r.get_uri().to_string();
    let mut b = vec![];
    r.body_mut().as_reader().take(max).read_to_end(&mut b).ok()?;
    Some((b, tipo, fim))
}

fn miniatura(url: &str) -> Option<String> {
    let (b, ..) = baixar(url, 10 * 1024 * 1024)?;
    reduzir(&b)
}

fn reduzir(b: &[u8]) -> Option<String> {
    let img = image::load_from_memory(b).ok()?;
    let img = if img.width() > 480 || img.height() > 480 { img.thumbnail(480, 480) } else { img }.to_rgba8();
    // JPEG não tem transparência: logotipos vão sobre branco.
    let rgb = image::RgbImage::from_fn(img.width(), img.height(), |x, y| {
        let [r, g, b, a] = img.get_pixel(x, y).0.map(u32::from);
        image::Rgb([r, g, b].map(|c| ((c * a + 255 * (255 - a)) / 255) as u8))
    });
    let mut v = std::io::Cursor::new(vec![]);
    rgb.write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut v, 80)).ok()?;
    Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(v.into_inner())))
}

// --------------------------------------------------------------------- sites

fn do_youtube(u: &Url) -> Option<Previa> {
    let host = u.host_str()?.trim_start_matches("www.").trim_start_matches("m.").trim_start_matches("music.");
    if !matches!(host, "youtube.com" | "youtu.be") {
        return None;
    }
    let consulta = Url::parse_with_params("https://www.youtube.com/oembed", [("format", "json"), ("url", u.as_str())]).ok()?;
    let v: serde_json::Value = serde_json::from_slice(&baixar(consulta.as_str(), 100_000)?.0).ok()?;
    Some(Previa {
        url: u.to_string(),
        titulo: v["title"].as_str().filter(|t| !t.is_empty())?.into(),
        site: match v["author_name"].as_str() {
            Some(a) if !a.is_empty() => format!("YouTube, {a}"),
            _ => "YouTube".into(),
        },
        imagem: v["thumbnail_url"].as_str().and_then(miniatura),
        video: v["type"] == "video",
    })
}

fn da_pagina(u: &Url) -> Res<Previa> {
    let falha = || "Não consegui a prévia desse link. O site pode não oferecer ou estar fora do ar".to_string();
    let (corpo, tipo, fim) = baixar(u.as_str(), 2 * 1024 * 1024).ok_or_else(falha)?;
    let host = |s: &str| {
        Url::parse(s).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string())).unwrap_or_default()
    };
    if tipo.starts_with("image/") {
        let nome = u.path_segments().and_then(|mut s| s.next_back()).filter(|s| !s.is_empty()).unwrap_or("Imagem");
        let nome = percent_encoding::percent_decode_str(nome).decode_utf8_lossy().into_owned();
        let imagem = Some(reduzir(&corpo).ok_or_else(falha)?);
        return Ok(Previa { url: u.to_string(), titulo: nome, site: host(&fim), imagem, video: false });
    }
    if !tipo.is_empty() && !tipo.contains("html") {
        return Err(falha());
    }
    let html = em_texto(&corpo, &tipo);
    let d = ler_html(&html);
    let imagem = d.imagem.and_then(|i| Url::parse(&fim).ok()?.join(&i).ok()).and_then(|i| miniatura(i.as_str()));
    Ok(Previa {
        url: u.to_string(),
        titulo: d.titulo.map(|t| if host(&fim) == "store.steampowered.com" { sem_promocao(&t) } else { t }).ok_or_else(falha)?,
        site: d.site.unwrap_or_else(|| host(&fim)),
        imagem,
        video: false,
    })
}

/// A Steam põe a promoção do dia no título, e ela ficaria velha na nota.
fn sem_promocao(t: &str) -> String {
    for (fim, economize, em) in [(" no Steam", "Economize ", "% em "), (" on Steam", "Save ", "% on ")] {
        let Some(nome) = t.strip_suffix(fim) else { continue };
        return match nome.strip_prefix(economize).and_then(|r| r.split_once(em)) {
            Some((n, jogo)) if n.chars().all(|c| c.is_ascii_digit()) => jogo.into(),
            _ => nome.into(),
        };
    }
    t.into()
}

fn em_texto(b: &[u8], tipo: &str) -> String {
    let inicio = String::from_utf8_lossy(&b[..b.len().min(2048)]).to_lowercase();
    let antigo = |s: &str| s.contains("iso-8859-1") || s.contains("windows-1252");
    if antigo(tipo) || (!tipo.contains("charset") && antigo(&inicio)) {
        b.iter().map(|&c| c as char).collect()
    } else {
        String::from_utf8_lossy(b).into_owned()
    }
}

#[derive(Default, Debug)]
struct Dados {
    titulo: Option<String>,
    site: Option<String>,
    imagem: Option<String>,
}

/// O que o site prepara para redes sociais (`og:` e `twitter:`), ou o título da página.
fn ler_html(html: &str) -> Dados {
    let mut metas: Vec<(String, String)> = vec![];
    let mut titulo = None;
    let mut resto = html;
    while let Some(i) = resto.find('<') {
        resto = &resto[i + 1..];
        let nome: String = resto.chars().take_while(char::is_ascii_alphabetic).collect::<String>().to_lowercase();
        match nome.as_str() {
            "meta" => {
                let (attrs, depois) = atributos(&resto[4..]);
                resto = depois;
                let pega = |n: &str| attrs.iter().find(|(k, _)| k == n).map(|(_, v)| v.clone());
                if let (Some(k), Some(v)) = (pega("property").or_else(|| pega("name")), pega("content")) {
                    metas.push((k.to_lowercase(), v));
                }
            }
            "title" if titulo.is_none() => {
                if let Some((_, t)) = resto.split_once('>') {
                    titulo = limpar(t.split('<').next().unwrap_or(""), 200);
                }
            }
            // Dentro de script há textos que parecem marcação.
            "script" | "style" => match resto.to_ascii_lowercase().find(&format!("</{nome}")) {
                Some(f) => resto = &resto[f..],
                None => break,
            },
            "body" if titulo.is_some() && metas.iter().any(|(k, _)| k == "og:title") => break,
            _ => {}
        }
    }
    let acha = |nomes: &[&str], max| nomes.iter().find_map(|n| metas.iter().find(|(k, v)| k == n && !v.trim().is_empty()).and_then(|(_, v)| limpar(v, max)));
    Dados {
        titulo: acha(&["og:title", "twitter:title"], 200).or(titulo),
        site: acha(&["og:site_name"], 60),
        imagem: acha(&["og:image", "og:image:url", "og:image:secure_url", "twitter:image", "twitter:image:src"], 4000),
    }
}

/// Lê `nome="valor"` até o fim da marca; devolve também o que vem depois dela.
fn atributos(s: &str) -> (Vec<(String, String)>, &str) {
    let mut v = vec![];
    let mut r = s;
    loop {
        r = r.trim_start_matches(|c: char| c.is_whitespace() || c == '/');
        if r.is_empty() || r.starts_with('>') {
            return (v, r);
        }
        let n = r.find(|c: char| c.is_whitespace() || matches!(c, '=' | '>' | '/')).unwrap_or(r.len());
        if n == 0 {
            r = &r[1..];
            continue;
        }
        let nome = r[..n].to_lowercase();
        r = r[n..].trim_start();
        let Some(valor) = r.strip_prefix('=') else {
            v.push((nome, String::new()));
            continue;
        };
        r = valor.trim_start();
        let (val, depois) = match r.chars().next() {
            Some(q @ ('"' | '\'')) => r[1..].split_once(q).unwrap_or((&r[1..], "")),
            _ => r.split_at(r.find(|c: char| c.is_whitespace() || c == '>').unwrap_or(r.len())),
        };
        v.push((nome, val.to_string()));
        r = depois;
    }
}

fn limpar(s: &str, max: usize) -> Option<String> {
    let t = entidades(s).split_whitespace().collect::<Vec<_>>().join(" ");
    let t: String = t.chars().filter(|c| !c.is_control()).take(max).collect();
    (!t.is_empty()).then_some(t)
}

fn entidades(s: &str) -> String {
    let mut saida = String::new();
    let mut r = s;
    while let Some(i) = r.find('&') {
        saida.push_str(&r[..i]);
        r = &r[i..];
        let achada = r.find(';').filter(|f| *f <= 10).and_then(|f| {
            let e = &r[1..f];
            let c = match e {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" | "rsquo" => '\'',
                "nbsp" => ' ',
                "ndash" | "mdash" => '-',
                _ => {
                    let n = e.strip_prefix('#')?;
                    let cod = match n.strip_prefix(['x', 'X']) {
                        Some(h) => u32::from_str_radix(h, 16).ok()?,
                        None => n.parse().ok()?,
                    };
                    char::from_u32(cod)?
                }
            };
            Some((c, f))
        });
        match achada {
            Some((c, f)) => {
                saida.push(c);
                r = &r[f + 1..];
            }
            None => {
                saida.push('&');
                r = &r[1..];
            }
        }
    }
    saida + r
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn le_o_que_o_site_oferece() {
        let d = ler_html(
            r#"<html><head><script>var a = '<meta property="og:title" content="errado">'</script>
            <TITLE>Da página</TITLE>
            <meta content='Hades &amp; o &#39;fim&#x27; > tudo' property="og:title"/>
            <meta property=og:site_name content=Steam><meta name="twitter:image" content="/a.jpg?x=1&amp;y=2">"#,
        );
        assert_eq!(d.titulo.as_deref(), Some("Hades & o 'fim' > tudo"));
        assert_eq!(d.site.as_deref(), Some("Steam"));
        assert_eq!(d.imagem.as_deref(), Some("/a.jpg?x=1&y=2"));
        let d = ler_html("<title>\n Só &eacute; título &\n</title><meta property='og:title' content=''><meta");
        assert_eq!(d.titulo.as_deref(), Some("Só &eacute; título &"));
        assert!(ler_html("< <é <meta content=\"").titulo.is_none());
        assert_eq!(em_texto(b"P\xe1gina", "text/html; charset=iso-8859-1"), "Página");
    }

    #[test]
    fn steam_sem_promocao() {
        assert_eq!(sem_promocao("Economize 50% em Hollow Knight no Steam"), "Hollow Knight");
        assert_eq!(sem_promocao("Hades no Steam"), "Hades");
        assert_eq!(sem_promocao("Save 50% on Hollow Knight on Steam"), "Hollow Knight");
        assert_eq!(sem_promocao("Hades on Steam"), "Hades");
    }

    #[test]
    fn nao_alcanca_a_rede_de_casa() {
        for ip in ["127.0.0.1", "192.168.0.1", "10.1.1.1", "169.254.1.1", "0.0.0.0", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"] {
            assert!(de_casa(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["8.8.8.8", "2606:4700::1"] {
            assert!(!de_casa(ip.parse().unwrap()), "{ip}");
        }
    }

    #[test]
    fn guarda_e_esquece() {
        let t = tempfile::tempdir().unwrap();
        let u = "https://exemplo.com/a";
        assert!(guardada(t.path(), u).is_none());
        let p = Previa { url: u.into(), titulo: "A".into(), site: "exemplo.com".into(), imagem: None, video: false };
        gravar(&arquivo(t.path(), u), &serde_json::to_vec(&p).unwrap()).unwrap();
        // Guardada, nem tenta a internet.
        assert_eq!(buscar(t.path(), u).unwrap().titulo, "A");
        esquecer(t.path(), u).unwrap();
        esquecer(t.path(), u).unwrap();
        assert!(guardada(t.path(), u).is_none());
    }
}
