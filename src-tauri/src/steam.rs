//! Busca de capas na loja da Steam. Só roda quando a pessoa pede.

use crate::cofre::Res;
use crate::idioma::tx;
use serde::Serialize;
use serde_json::Value;
use std::time::Duration;

#[derive(Serialize)]
pub struct JogoSteam {
    pub id: u32,
    pub nome: String,
    pub miniatura: String,
}

pub fn agente() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(15)))
        .build()
        .into()
}

pub fn json(req: ureq::RequestBuilder<ureq::typestate::WithoutBody>) -> Res<Value> {
    req.call()
        .and_then(|mut r| r.body_mut().read_json::<Value>())
        .map_err(|_| "A loja não respondeu. Confira a internet e tente de novo".to_string())
}

pub fn buscar(termo: &str) -> Res<Vec<JogoSteam>> {
    let v = json(
        agente()
            .get("https://store.steampowered.com/api/storesearch/")
            .query("term", termo)
            .query("cc", tx("br", "us"))
            .query("l", tx("brazilian", "english")),
    )?;
    Ok(v["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|i| {
            Some(JogoSteam {
                id: i["id"].as_u64()?.try_into().ok()?,
                nome: i["name"].as_str()?.into(),
                miniatura: i["tiny_image"].as_str().unwrap_or("").into(),
            })
        })
        .take(6)
        .collect())
}

pub fn baixar(url: &str) -> Option<Vec<u8>> {
    let mut r = agente().get(url).call().ok()?;
    let b = r.body_mut().with_config().limit(15 * 1024 * 1024).read_to_vec().ok()?;
    image::guess_format(&b).ok().map(|_| b)
}

/// `(capa em pé, arte larga)`. Jogos recentes podem não ter as duas no endereço
/// fixo; nesse caso vale a imagem da página da loja.
pub fn artes(id: u32) -> (Option<Vec<u8>>, Option<Vec<u8>>) {
    let base = format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{id}");
    let (capa, fundo) = std::thread::scope(|s| {
        let c = s.spawn(|| baixar(&format!("{base}/library_600x900.jpg")));
        let f = s.spawn(|| baixar(&format!("{base}/library_hero.jpg")));
        (c.join().ok().flatten(), f.join().ok().flatten())
    });
    if capa.is_some() && fundo.is_some() {
        return (capa, fundo);
    }
    let loja = json(
        agente()
            .get("https://store.steampowered.com/api/appdetails")
            .query("appids", id.to_string())
            .query("filters", "basic"),
    )
    .ok()
    .and_then(|v| baixar(v[id.to_string()]["data"]["header_image"].as_str()?));
    (capa.or_else(|| loja.clone()), fundo.or(loja))
}

/// Matiz dominante (0 a 359), pesando pixels saturados e nem escuros nem claros.
pub fn matiz(dados: &[u8]) -> Option<u16> {
    let img = image::load_from_memory(dados).ok()?.thumbnail(64, 64).to_rgb8();
    let mut caixas = [0f32; 36];
    for p in img.pixels() {
        let [r, g, b] = p.0.map(|c| c as f32 / 255.0);
        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let d = max - min;
        if d < 0.05 || max < 0.12 {
            continue;
        }
        let h = if max == r {
            ((g - b) / d).rem_euclid(6.0)
        } else if max == g {
            (b - r) / d + 2.0
        } else {
            (r - g) / d + 4.0
        } * 60.0;
        caixas[(h / 10.0) as usize % 36] += d * d;
    }
    // Soma com as vizinhas para uma cor espalhada em duas faixas não perder.
    let (i, peso) = (0..36)
        .map(|i| (i, caixas[(i + 35) % 36] * 0.5 + caixas[i] + caixas[(i + 1) % 36] * 0.5))
        .max_by(|a, b| a.1.total_cmp(&b.1))?;
    (peso > 0.3).then_some(i as u16 * 10 + 5)
}

#[cfg(test)]
mod testes {
    #[test]
    fn acha_a_cor_dominante() {
        let mut img = image::RgbImage::from_pixel(80, 80, image::Rgb([20, 20, 20]));
        for (x, _, p) in img.enumerate_pixels_mut() {
            if x > 40 {
                *p = image::Rgb([30, 200, 60]);
            }
        }
        let mut v = std::io::Cursor::new(vec![]);
        img.write_to(&mut v, image::ImageFormat::Png).unwrap();
        let m = super::matiz(v.get_ref()).unwrap();
        assert!((110..=150).contains(&m), "{m}");
        assert!(super::matiz(b"nada").is_none());
    }
}
