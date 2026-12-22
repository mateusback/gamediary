//! Capas da loja do Xbox, para jogos que não estão na Steam, como Valorant e Fortnite.
//! Só roda quando a pessoa pede.

use crate::cofre::Res;
use crate::idioma::tx;
use crate::steam::{agente, baixar, json};
use serde::Serialize;
use serde_json::Value;

const BASE: &str = "https://displaycatalog.mp.microsoft.com/v7.0";

#[derive(Serialize, Debug)]
pub struct JogoXbox {
    pub id: String,
    pub nome: String,
    pub miniatura: String,
}

/// As imagens vêm sem `https:`, e só valem as do servidor da loja.
fn imagem(uri: &str, largura: u32) -> Option<String> {
    uri.starts_with("//store-images.s-microsoft.com/").then(|| format!("https:{uri}?w={largura}&q=85&format=jpg"))
}

/// "VALORANT PC" e "Roblox - Windows" são só o jogo.
fn limpo(nome: &str) -> String {
    let n = nome.trim();
    [" - Windows", " for Windows", " PC", " (PC)"].iter().find_map(|s| n.strip_suffix(s)).unwrap_or(n).trim().into()
}

pub fn buscar(termo: &str) -> Res<Vec<JogoXbox>> {
    let v = json(
        agente()
            .get(format!("{BASE}/productFamilies/autosuggest"))
            .query("query", termo)
            .query("market", tx("BR", "US"))
            .query("languages", tx("pt-BR", "en-US"))
            .query("productFamilyNames", "Games")
            .query("platformdependencyname", "windows.desktop"),
    )?;
    Ok(ler_busca(&v))
}

fn ler_busca(v: &Value) -> Vec<JogoXbox> {
    let lista = |v: &Value, k: &str| v[k].as_array().cloned().unwrap_or_default();
    lista(v, "Results")
        .iter()
        .flat_map(|r| lista(r, "Products"))
        .filter_map(|p| {
            Some(JogoXbox {
                id: p["ProductId"].as_str()?.into(),
                nome: limpo(p["Title"].as_str()?),
                miniatura: p["Icon"].as_str().and_then(|u| imagem(u, 184)).unwrap_or_default(),
            })
        })
        .take(4)
        .collect()
}

/// `(capa em pé, arte larga)`.
pub fn artes(id: &str) -> Res<(Option<Vec<u8>>, Option<Vec<u8>>)> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Jogo inválido".into());
    }
    let v = json(
        agente()
            .get(format!("{BASE}/products"))
            .query("bigIds", id)
            .query("market", tx("BR", "US"))
            .query("languages", tx("pt-BR", "en-US"))
            .query("fieldsTemplate", "Details"),
    )?;
    let imagens = v["Products"][0]["LocalizedProperties"][0]["Images"].as_array().cloned().unwrap_or_default();
    let acha = |tipos: &[&str], largura| {
        tipos
            .iter()
            .find_map(|t| imagens.iter().find(|i| i["ImagePurpose"] == *t))
            .and_then(|i| imagem(i["Uri"].as_str()?, largura))
            .and_then(|u| baixar(&u))
    };
    Ok((acha(&["Poster", "BoxArt"], 600), acha(&["SuperHeroArt", "TitledHeroArt"], 1920)))
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn le_a_busca() {
        let v = serde_json::json!({ "Results": [{ "Products": [
            { "ProductId": "9N", "Title": "VALORANT PC", "Icon": "//store-images.s-microsoft.com/image/a" },
            { "ProductId": "9P", "Title": "Roblox - Windows", "Icon": "//outro.com/a" },
            { "Title": "sem número" }
        ] }] });
        let l = ler_busca(&v);
        assert_eq!(l.len(), 2);
        assert_eq!((l[0].nome.as_str(), l[1].nome.as_str()), ("VALORANT", "Roblox"));
        assert_eq!(l[0].miniatura, "https://store-images.s-microsoft.com/image/a?w=184&q=85&format=jpg");
        assert!(l[1].miniatura.is_empty());
        assert!(ler_busca(&Value::Null).is_empty());
        assert!(artes("9N&x=1").is_err());
    }
}
