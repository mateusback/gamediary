//! O cofre: uma pasta comum com arquivos Markdown, que também abre no Obsidian.
//!
//! ```text
//! Cofre/
//!   Caixa de entrada.md          ideias ainda sem jogo
//!   Foco.md                      o jogo da vez e o histórico de trocas
//!   Anexos/                      fotos, áudios e capas
//!   Jogos/<jogo>/Jogo.md         dados e anotações livres
//!   Jogos/<jogo>/Para fazer.md   checklist do jogo
//!   Jogos/<jogo>/Diário/*.md     um arquivo por sessão
//! ```

use crate::idioma::tx;
use chrono::{Local, NaiveDateTime};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

pub type Res<T> = Result<T, String>;

const FORMATO_DATA: &str = "%Y-%m-%dT%H:%M";
const ENTRADA: &str = "Caixa de entrada.md";
const FOCO: &str = "Foco.md";

fn erro(contexto: &str) -> impl Fn(io::Error) -> String + '_ {
    move |e| format!("{contexto}: {e}")
}

// ---------------------------------------------------------------- frontmatter

/// Documento com cabeçalho YAML simples. As linhas que o app não conhece são
/// mantidas como estão, para não estragar o que foi escrito em outro editor.
#[derive(Default, Debug, Clone)]
pub struct Doc {
    linhas: Vec<String>,
    pub corpo: String,
}

impl Doc {
    pub fn ler(texto: &str) -> Doc {
        let texto = texto.trim_start_matches('\u{feff}').replace("\r\n", "\n");
        if let Some(resto) = texto.strip_prefix("---\n") {
            let fim = if resto == "---" {
                Some((0, 3))
            } else if resto.starts_with("---\n") {
                Some((0, 4))
            } else {
                resto.find("\n---\n").map(|i| (i, 5)).or_else(|| {
                    resto.ends_with("\n---").then(|| (resto.len() - 4, 4))
                })
            };
            if let Some((i, pula)) = fim {
                let corpo = &resto[i + pula..];
                return Doc {
                    linhas: resto[..i].lines().map(String::from).collect(),
                    corpo: corpo.strip_prefix('\n').unwrap_or(corpo).to_string(),
                };
            }
        }
        Doc { linhas: vec![], corpo: texto }
    }

    pub fn get(&self, chave: &str) -> Option<String> {
        self.linhas.iter().find_map(|l| {
            let v = l.strip_prefix(chave)?.strip_prefix(':')?.trim();
            let v = match v.strip_prefix('"').and_then(|x| x.strip_suffix('"')) {
                Some(x) => x.replace("\\\"", "\"").replace("\\\\", "\\"),
                None => v.to_string(),
            };
            (!v.is_empty()).then_some(v)
        })
    }

    pub fn set(&mut self, chave: &str, valor: Option<&str>) {
        let pos = self.linhas.iter().position(|l| {
            l.strip_prefix(chave).is_some_and(|r| r.starts_with(':'))
        });
        let valor = valor.map(|v| v.replace(['\n', '\r'], " ")).filter(|v| !v.trim().is_empty());
        match (pos, valor) {
            (Some(i), None) => {
                self.linhas.remove(i);
            }
            (None, None) => {}
            (pos, Some(v)) => {
                let simples = v.trim() == v
                    && v.chars().next().is_some_and(char::is_alphanumeric)
                    && !v.contains([':', '#', '"', '\\']);
                let v = if simples || chave == "data" {
                    v
                } else {
                    format!("\"{}\"", v.replace('\\', "\\\\").replace('"', "\\\""))
                };
                let linha = format!("{chave}: {v}");
                match pos {
                    Some(i) => self.linhas[i] = linha,
                    None => self.linhas.push(linha),
                }
            }
        }
    }

    pub fn texto(&self) -> String {
        if self.linhas.is_empty() {
            return self.corpo.clone();
        }
        format!("---\n{}\n---\n\n{}", self.linhas.join("\n"), self.corpo)
    }
}

// ---------------------------------------------------------------------- tipos

#[derive(Serialize, Debug, Clone)]
pub struct Tarefa {
    /// Caminho relativo ao cofre, com `/`.
    pub arquivo: String,
    pub linha: usize,
    /// Linha original inteira. Serve para conferir que o arquivo não mudou.
    pub bruto: String,
    pub texto: String,
    pub feita: bool,
    pub feita_em: Option<String>,
    pub link: Option<String>,
    pub anexo: Option<String>,
    /// Sessão de onde veio, quando a checklist está dentro do diário.
    pub sessao: Option<String>,
}

#[derive(Serialize, Debug, Clone)]
pub struct Sessao {
    pub id: String,
    pub numero: usize,
    pub titulo: String,
    pub data: String,
    pub minutos: u32,
    pub como_foi: Option<String>,
    pub resumo: String,
    pub fotos: Vec<String>,
    pub audios: usize,
}

#[derive(Serialize, Debug, Clone)]
pub struct Jogo {
    pub id: String,
    pub nome: String,
    pub status: String,
    pub plataforma: Option<String>,
    pub steam: Option<u32>,
    /// Programa do jogo no Windows, para os de fora da Steam.
    pub programa: Option<String>,
    pub capa: Option<String>,
    pub fundo: Option<String>,
    pub cor: Option<u16>,
    pub criado: String,
    /// O primeiro passo da próxima sessão.
    pub proximo: Option<String>,
    pub notas: String,
    pub sessoes: Vec<Sessao>,
    pub tarefas: Vec<Tarefa>,
}

#[derive(Serialize, Debug, Clone)]
pub struct Biblioteca {
    pub pasta: String,
    pub jogos: Vec<Jogo>,
    pub entrada: Vec<Tarefa>,
    pub foco: Option<Foco>,
}

/// O combinado: um jogo, por algumas sessões, antes de decidir de novo.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Foco {
    pub jogo: String,
    pub desde: String,
    pub meta: u32,
    /// Sessões já feitas dentro do combinado.
    pub feitas: u32,
}

/// O que a pessoa conta ao fechar o jogo.
#[derive(Deserialize, Debug, Clone, Default)]
#[serde(default)]
pub struct Fim {
    /// Quando foi, numa sessão registrada depois. Vazio é agora.
    pub data: Option<String>,
    pub minutos: u32,
    pub objetivo: String,
    /// "sim", "em parte" ou "não".
    pub cumprido: Option<String>,
    pub como_foi: Option<String>,
    pub corpo: String,
    pub proximo: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct SessaoAberta {
    pub titulo: String,
    pub data: String,
    pub minutos: u32,
    pub como_foi: Option<String>,
    pub corpo: String,
}

#[derive(Serialize, Debug, Clone)]
pub struct Achado {
    pub jogo: String,
    pub sessao: Option<String>,
    pub titulo: String,
    pub trecho: String,
}

#[derive(Deserialize, Debug, Clone, Default)]
#[serde(default)]
pub struct DadosJogo {
    pub nome: String,
    pub status: Option<String>,
    pub plataforma: Option<String>,
    pub steam: Option<u32>,
    pub programa: Option<String>,
    pub capa: Option<String>,
    pub fundo: Option<String>,
    pub cor: Option<u16>,
}

// ----------------------------------------------------------------- utilitários

/// Troca o que o Windows não aceita em nome de arquivo.
pub fn nome_seguro(nome: &str) -> String {
    let s: String = nome
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '[' | ']' | '#' | '^' => ' ',
            c if c.is_control() => ' ',
            c => c,
        })
        .collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let s: String = s.chars().take(80).collect();
    let s = s.trim_matches(['.', ' ']).to_string();
    let base = s.split('.').next().unwrap_or("").to_uppercase();
    let reservado = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && base.ends_with(|c: char| c.is_ascii_digit()));
    if s.is_empty() {
        "Sem nome".into()
    } else if reservado {
        format!("{s}_")
    } else {
        s
    }
}

/// Um único componente de caminho, sem escapar da pasta.
fn componente(nome: &str) -> Res<&str> {
    let mut partes = Path::new(nome).components();
    match (partes.next(), partes.next()) {
        (Some(Component::Normal(p)), None) if p == nome && !nome.contains(['/', '\\', ':']) => {
            Ok(nome)
        }
        _ => Err(format!("Nome inválido: {nome}")),
    }
}

/// Grava num temporário e renomeia, para nunca deixar uma nota pela metade.
pub fn gravar(caminho: &Path, dados: &[u8]) -> Res<()> {
    if let Some(pai) = caminho.parent() {
        fs::create_dir_all(pai).map_err(erro("Não consegui criar a pasta"))?;
    }
    let mut nome = caminho.file_name().unwrap_or_default().to_os_string();
    nome.push(".tmp");
    let tmp = caminho.with_file_name(nome);
    fs::write(&tmp, dados).map_err(erro("Não consegui salvar"))?;
    // OneDrive e antivírus podem segurar o arquivo por um instante.
    for tentativa in 0..5 {
        match fs::rename(&tmp, caminho) {
            Ok(()) => return Ok(()),
            Err(e) if tentativa == 4 => {
                let _ = fs::remove_file(&tmp);
                return Err(format!("Não consegui salvar: {e}"));
            }
            Err(_) => std::thread::sleep(std::time::Duration::from_millis(60)),
        }
    }
    unreachable!()
}

fn agora() -> String {
    Local::now().format(FORMATO_DATA).to_string()
}

/// `(prefixo até o "[", marcador, resto)` de uma linha de checklist.
fn partir_tarefa(linha: &str) -> Option<(&str, char, &str)> {
    let semi = linha.trim_start();
    let recuo = linha.len() - semi.len();
    let depois = semi.strip_prefix(['-', '*', '+'])?.strip_prefix(' ')?;
    let mut c = depois.strip_prefix('[')?.chars();
    let marca = c.next()?;
    let resto = c.as_str().strip_prefix(']')?;
    if !(resto.is_empty() || resto.starts_with(' ')) {
        return None;
    }
    Some((&linha[..recuo + 3], marca, resto.trim_start()))
}

/// Nomes dentro de `![[...]]`, sem o tamanho opcional depois de `|`.
fn embutidos(texto: &str) -> Vec<String> {
    texto
        .split("![[")
        .skip(1)
        .filter_map(|p| p.split_once("]]"))
        .map(|(n, _)| n.split('|').next().unwrap_or(n).trim().to_string())
        .collect()
}

pub fn eh_audio(nome: &str) -> bool {
    let ext = nome.rsplit('.').next().unwrap_or("").to_lowercase();
    matches!(ext.as_str(), "webm" | "mp3" | "m4a" | "ogg" | "wav" | "flac" | "opus")
}

fn sem_embutidos(texto: &str) -> String {
    let mut saida = String::new();
    let mut resto = texto;
    while let Some(i) = resto.find("![[") {
        saida.push_str(&resto[..i]);
        match resto[i..].find("]]") {
            Some(f) => resto = &resto[i + f + 2..],
            None => {
                resto = &resto[i..];
                break;
            }
        }
    }
    saida.push_str(resto);
    saida
}

fn ler_tarefas(texto: &str, arquivo: &str, sessao: Option<&str>) -> Vec<Tarefa> {
    let mut em_codigo = false;
    let mut v = vec![];
    for (linha, bruto) in texto.lines().enumerate() {
        if bruto.trim_start().starts_with("```") {
            em_codigo = !em_codigo;
        }
        if em_codigo {
            continue;
        }
        let Some((_, marca, resto)) = partir_tarefa(bruto) else { continue };
        let anexo = embutidos(resto).into_iter().next();
        let resto = sem_embutidos(resto);
        // Mesma convenção de data do plugin Tasks do Obsidian.
        let (resto, feita_em) = match resto.split_once('✅') {
            Some((a, d)) => (a.to_string(), Some(d.trim().to_string())),
            None => (resto, None),
        };
        let link = resto
            .split_whitespace()
            .find(|p| p.starts_with("https://") || p.starts_with("http://"))
            .map(String::from);
        let mut limpo = resto;
        if let Some(l) = &link {
            limpo = limpo.replace(l.as_str(), "");
        }
        let limpo = limpo.split_whitespace().collect::<Vec<_>>().join(" ");
        if limpo.is_empty() && link.is_none() && anexo.is_none() {
            continue;
        }
        v.push(Tarefa {
            arquivo: arquivo.into(),
            linha,
            bruto: bruto.into(),
            texto: limpo,
            feita: marca != ' ',
            feita_em,
            link,
            anexo,
            sessao: sessao.map(String::from),
        });
    }
    v
}

fn sem_marcas(s: &str) -> String {
    s.replace("**", "").replace("[[", "").replace("]]", "")
}

fn resumir(corpo: &str) -> String {
    let limpo = sem_embutidos(corpo);
    let linhas: Vec<String> = limpo
        .lines()
        .filter(|l| partir_tarefa(l).is_none())
        .map(|l| {
            l.trim()
                .trim_start_matches(['#', '>', '-', '*', '+', ' '])
                .to_string()
        })
        .map(|l| sem_marcas(&l))
        .filter(|l| !l.is_empty())
        .collect();
    let mut s = String::new();
    for l in linhas {
        if s.ends_with(char::is_alphanumeric) {
            s.push('.');
        }
        if !s.is_empty() {
            s.push(' ');
        }
        s.push_str(&l);
    }
    if s.chars().count() > 260 {
        let corte: String = s.chars().take(260).collect();
        let corte = corte.rsplit_once(' ').map(|(a, _)| a.to_string()).unwrap_or(corte);
        format!("{corte}…")
    } else {
        s
    }
}

fn data_do_nome(id: &str) -> Option<String> {
    NaiveDateTime::parse_from_str(id.get(..15)?, "%Y-%m-%d %H%M")
        .ok()
        .map(|d| d.format(FORMATO_DATA).to_string())
}

// ----------------------------------------------------------------------- cofre

pub struct Cofre {
    pub raiz: PathBuf,
}

impl Cofre {
    pub fn abrir(raiz: PathBuf) -> Res<Cofre> {
        for p in ["Jogos", "Anexos"] {
            fs::create_dir_all(raiz.join(p)).map_err(erro("Não consegui criar a pasta do diário"))?;
        }
        Ok(Cofre { raiz })
    }

    pub fn anexos(&self) -> PathBuf {
        self.raiz.join("Anexos")
    }

    pub fn dir_jogo(&self, jogo: &str) -> Res<PathBuf> {
        Ok(self.raiz.join("Jogos").join(componente(jogo)?))
    }

    pub fn caminho_sessao(&self, jogo: &str, sessao: &str) -> Res<PathBuf> {
        componente(sessao)?;
        Ok(self.dir_jogo(jogo)?.join("Diário").join(format!("{sessao}.md")))
    }

    /// Caminho vindo da interface, sempre preso à pasta do cofre.
    fn relativo(&self, arquivo: &str) -> Res<PathBuf> {
        let mut p = self.raiz.clone();
        for parte in arquivo.split('/') {
            p.push(componente(parte)?);
        }
        Ok(p)
    }

    fn ler(&self, p: &Path) -> Res<String> {
        let b = fs::read(p).map_err(erro("Não consegui ler a nota"))?;
        Ok(String::from_utf8_lossy(&b).into_owned())
    }

    fn ler_ou_vazio(&self, p: &Path) -> Res<String> {
        if p.exists() {
            self.ler(p)
        } else {
            Ok(String::new())
        }
    }

    // ------------------------------------------------------------ biblioteca

    pub fn biblioteca(&self) -> Res<Biblioteca> {
        let mut jogos = vec![];
        for e in fs::read_dir(self.raiz.join("Jogos")).map_err(erro("Não consegui abrir o diário"))? {
            let e = e.map_err(erro("Não consegui abrir o diário"))?;
            let id = e.file_name().to_string_lossy().into_owned();
            if e.path().is_dir() && !id.starts_with('.') {
                jogos.push(self.jogo(&id)?);
            }
        }
        jogos.sort_by_key(|j| j.nome.to_lowercase());
        let entrada = self.ler_ou_vazio(&self.raiz.join(ENTRADA))?;
        let foco = self.foco(&jogos)?;
        Ok(Biblioteca {
            foco,
            pasta: self.raiz.to_string_lossy().into_owned(),
            jogos,
            entrada: ler_tarefas(&entrada, ENTRADA, None),
        })
    }

    pub fn jogo(&self, id: &str) -> Res<Jogo> {
        let dir = self.dir_jogo(id)?;
        let doc = Doc::ler(&self.ler_ou_vazio(&dir.join("Jogo.md"))?);
        let fazer = self.ler_ou_vazio(&dir.join("Para fazer.md"))?;
        let mut tarefas = ler_tarefas(&fazer, &format!("Jogos/{id}/Para fazer.md"), None);
        let mut sessoes = vec![];

        if let Ok(lista) = fs::read_dir(dir.join("Diário")) {
            for e in lista.flatten() {
                let nome = e.file_name().to_string_lossy().into_owned();
                let Some(sid) = nome.strip_suffix(".md") else { continue };
                let texto = self.ler(&e.path())?;
                let d = Doc::ler(&texto);
                tarefas.extend(ler_tarefas(
                    &texto,
                    &format!("Jogos/{id}/Diário/{nome}"),
                    Some(sid),
                ));
                let (audios, fotos): (Vec<_>, Vec<_>) =
                    embutidos(&d.corpo).into_iter().partition(|n| eh_audio(n));
                sessoes.push(Sessao {
                    id: sid.into(),
                    numero: 0,
                    titulo: d.get("titulo").unwrap_or_default(),
                    data: d
                        .get("data")
                        .or_else(|| data_do_nome(sid))
                        .unwrap_or_else(|| sid.to_string()),
                    minutos: d.get("minutos").and_then(|m| m.parse().ok()).unwrap_or(0),
                    como_foi: d.get("como_foi"),
                    resumo: resumir(&d.corpo),
                    fotos,
                    audios: audios.len(),
                });
            }
        }
        sessoes.sort_by(|a, b| (&a.data, &a.id).cmp(&(&b.data, &b.id)));
        for (i, s) in sessoes.iter_mut().enumerate() {
            s.numero = i + 1;
        }
        sessoes.reverse();

        Ok(Jogo {
            id: id.into(),
            nome: doc.get("nome").unwrap_or_else(|| id.into()),
            status: doc.get("status").unwrap_or_else(|| "jogando".into()),
            plataforma: doc.get("plataforma"),
            steam: doc.get("steam").and_then(|s| s.parse().ok()),
            programa: doc.get("programa"),
            capa: doc.get("capa"),
            fundo: doc.get("fundo"),
            cor: doc.get("cor").and_then(|s| s.parse().ok()),
            criado: doc.get("criado").unwrap_or_default(),
            proximo: doc.get("proximo"),
            notas: doc.corpo,
            sessoes,
            tarefas,
        })
    }

    pub fn criar_jogo(&self, d: &DadosJogo) -> Res<String> {
        if d.nome.trim().is_empty() {
            return Err("Escreva o nome do jogo".into());
        }
        let base = nome_seguro(&d.nome);
        let mut id = base.clone();
        let mut n = 2;
        while self.dir_jogo(&id)?.exists() {
            id = format!("{base} {n}");
            n += 1;
        }
        let mut doc = Doc::default();
        doc.set("criado", Some(&Local::now().format("%Y-%m-%d").to_string()));
        aplicar(&mut doc, d);
        gravar(&self.dir_jogo(&id)?.join("Jogo.md"), doc.texto().as_bytes())?;
        Ok(id)
    }

    pub fn editar_jogo(&self, id: &str, d: &DadosJogo) -> Res<()> {
        let p = self.dir_jogo(id)?.join("Jogo.md");
        let mut doc = Doc::ler(&self.ler_ou_vazio(&p)?);
        aplicar(&mut doc, d);
        gravar(&p, doc.texto().as_bytes())
    }

    pub fn salvar_notas(&self, id: &str, notas: &str) -> Res<()> {
        let p = self.dir_jogo(id)?.join("Jogo.md");
        let mut doc = Doc::ler(&self.ler_ou_vazio(&p)?);
        doc.corpo = notas.into();
        gravar(&p, doc.texto().as_bytes())
    }

    // --------------------------------------------------------------- sessões

    pub fn criar_sessao(&self, jogo: &str, minutos: u32) -> Res<String> {
        if !self.dir_jogo(jogo)?.is_dir() {
            return Err("Esse jogo não existe mais".into());
        }
        let base = Local::now().format("%Y-%m-%d %H%M").to_string();
        let mut id = base.clone();
        let mut n = 2;
        while self.caminho_sessao(jogo, &id)?.exists() {
            id = format!("{base} {n}");
            n += 1;
        }
        self.salvar_sessao(
            jogo,
            &id,
            &SessaoAberta {
                titulo: String::new(),
                data: agora(),
                minutos,
                como_foi: None,
                corpo: String::new(),
            },
        )?;
        Ok(id)
    }

    pub fn abrir_sessao(&self, jogo: &str, id: &str) -> Res<SessaoAberta> {
        let d = Doc::ler(&self.ler(&self.caminho_sessao(jogo, id)?)?);
        Ok(SessaoAberta {
            titulo: d.get("titulo").unwrap_or_default(),
            data: d.get("data").or_else(|| data_do_nome(id)).unwrap_or_default(),
            minutos: d.get("minutos").and_then(|m| m.parse().ok()).unwrap_or(0),
            como_foi: d.get("como_foi"),
            corpo: d.corpo,
        })
    }

    pub fn salvar_sessao(&self, jogo: &str, id: &str, s: &SessaoAberta) -> Res<()> {
        let p = self.caminho_sessao(jogo, id)?;
        let mut d = Doc::ler(&self.ler_ou_vazio(&p)?);
        d.set("titulo", Some(&s.titulo));
        d.set("data", Some(&s.data));
        d.set("minutos", (s.minutos > 0).then(|| s.minutos.to_string()).as_deref());
        d.set("como_foi", s.como_foi.as_deref());
        d.corpo = s.corpo.clone();
        gravar(&p, d.texto().as_bytes())
    }

    // ------------------------------------------------------------------ foco

    fn foco(&self, jogos: &[Jogo]) -> Res<Option<Foco>> {
        let d = Doc::ler(&self.ler_ou_vazio(&self.raiz.join(FOCO))?);
        let (Some(id), Some(desde)) = (d.get("jogo"), d.get("desde")) else {
            return Ok(None);
        };
        // Jogo apagado ou renomeado por fora: melhor escolher de novo que travar.
        Ok(jogos.iter().find(|j| j.id == id).map(|j| Foco {
            // Contagem em vez de horário: renovar logo depois de salvar não pode
            // contar a mesma sessão nos dois combinados.
            feitas: jogadas(j)
                .saturating_sub(d.get("sessoes_antes").and_then(|n| n.parse().ok()).unwrap_or(0)),
            meta: d.get("meta").and_then(|m| m.parse().ok()).unwrap_or(5),
            jogo: id,
            desde,
        }))
    }

    /// Define o jogo da vez e registra a troca no corpo do arquivo.
    pub fn focar(&self, jogo: Option<&str>, meta: u32, motivo: &str) -> Res<()> {
        if let Some(j) = jogo {
            if !self.dir_jogo(j)?.is_dir() {
                return Err("Esse jogo não existe mais".into());
            }
        }
        let p = self.raiz.join(FOCO);
        let mut d = Doc::ler(&self.ler_ou_vazio(&p)?);
        let antes = d.get("jogo");
        let linha = match (&antes, jogo) {
            (Some(a), Some(j)) if a == j => tx(format!("mais {meta} sessões com {j}"), format!("{meta} more sessions with {j}")),
            (_, Some(j)) => tx(format!("comecei {j}, {meta} sessões"), format!("started {j}, {meta} sessions")),
            (Some(a), None) => tx(format!("parei com {a}"), format!("stopped {a}")),
            (None, None) => return Ok(()),
        };
        let motivo = motivo.split_whitespace().collect::<Vec<_>>().join(" ");
        let motivo = if motivo.is_empty() { motivo } else { format!(" ({motivo})") };
        d.set("jogo", jogo);
        d.set("desde", jogo.map(|_| agora()).as_deref());
        let antes = jogo.map(|j| self.jogo(j).map(|x| jogadas(&x))).transpose()?;
        d.set("sessoes_antes", antes.map(|n| n.to_string()).as_deref());
        d.set("meta", jogo.map(|_| meta.clamp(1, 99).to_string()).as_deref());
        if !d.corpo.is_empty() && !d.corpo.ends_with('\n') {
            d.corpo.push('\n');
        }
        d.corpo.push_str(&format!("- {}: {linha}{motivo}\n", Local::now().format("%Y-%m-%d")));
        gravar(&p, d.texto().as_bytes())
    }

    pub fn definir_proximo(&self, id: &str, passo: &str) -> Res<()> {
        let p = self.dir_jogo(id)?.join("Jogo.md");
        if !p.exists() {
            return Err("Esse jogo não existe mais".into());
        }
        let mut doc = Doc::ler(&self.ler(&p)?);
        doc.set("proximo", Some(passo.trim()));
        gravar(&p, doc.texto().as_bytes())
    }

    /// Fecha a sessão: página no diário, próximo passo e item da checklist.
    pub fn terminar_sessao(&self, jogo: &str, f: &Fim) -> Res<String> {
        if let Some(d) = &f.data {
            NaiveDateTime::parse_from_str(d, FORMATO_DATA).map_err(|_| "Confira o dia e a hora")?;
        }
        let id = self.criar_sessao(jogo, f.minutos)?;
        let objetivo = f.objetivo.split_whitespace().collect::<Vec<_>>().join(" ");
        let mut corpo = String::new();
        if !objetivo.is_empty() {
            let fim = match f.cumprido.as_deref() {
                Some("sim") => tx(", e consegui", ", and I did it"),
                Some("em parte") => tx(", e consegui em parte", ", and partly did it"),
                Some("não") => tx(", mas não deu", ", but it didn't happen"),
                _ => "",
            };
            corpo = format!("> {}: {objetivo}{fim}\n\n", tx("Fui para", "I set out to"));
        }
        corpo.push_str(f.corpo.trim());
        corpo.push('\n');
        let mut s = self.abrir_sessao(jogo, &id)?;
        s.corpo = corpo;
        s.como_foi = f.como_foi.clone();
        if let Some(d) = &f.data {
            s.data = d.clone();
        }
        self.salvar_sessao(jogo, &id, &s)?;
        self.definir_proximo(jogo, &f.proximo)?;
        if f.cumprido.as_deref() == Some("sim") {
            let feita = self.jogo(jogo)?.tarefas.into_iter().find(|t| !t.feita && t.texto == objetivo);
            if let Some(t) = feita {
                self.marcar_tarefa(&t.arquivo, t.linha, &t.bruto, true)?;
            }
        }
        Ok(id)
    }

    // --------------------------------------------------------------- tarefas

    fn arquivo_tarefas(&self, jogo: Option<&str>) -> Res<PathBuf> {
        match jogo {
            Some(j) => {
                let dir = self.dir_jogo(j)?;
                if !dir.is_dir() {
                    return Err("Esse jogo não existe mais".into());
                }
                Ok(dir.join("Para fazer.md"))
            }
            None => Ok(self.raiz.join(ENTRADA)),
        }
    }

    fn anexar_linha(&self, jogo: Option<&str>, linha: &str) -> Res<()> {
        let p = self.arquivo_tarefas(jogo)?;
        let mut t = self.ler_ou_vazio(&p)?;
        if !t.is_empty() && !t.ends_with('\n') {
            t.push('\n');
        }
        t.push_str(linha);
        t.push('\n');
        gravar(&p, t.as_bytes())
    }

    pub fn nova_tarefa(&self, jogo: Option<&str>, texto: &str, anexo: Option<&str>) -> Res<()> {
        let mut t = texto.split_whitespace().collect::<Vec<_>>().join(" ");
        if let Some(a) = anexo {
            componente(a)?;
            t = format!("{t} ![[{a}]]").trim().to_string();
        }
        if t.is_empty() {
            return Err("Escreva o que você quer lembrar".into());
        }
        self.anexar_linha(jogo, &format!("- [ ] {t}"))
    }

    /// Troca (ou remove, com `None`) a linha de uma tarefa. Se o arquivo mudou
    /// por fora, procura a mesma linha em outra posição antes de desistir.
    fn trocar_linha(&self, arquivo: &str, linha: usize, bruto: &str, nova: Option<String>) -> Res<()> {
        let p = self.relativo(arquivo)?;
        let texto = self.ler(&p)?;
        let mut linhas: Vec<String> = texto.lines().map(String::from).collect();
        let i = if linhas.get(linha).map(String::as_str) == Some(bruto) {
            linha
        } else {
            linhas
                .iter()
                .position(|l| l == bruto)
                .ok_or("Essa anotação mudou no arquivo. Atualize e tente de novo")?
        };
        match nova {
            Some(n) => linhas[i] = n,
            None => {
                linhas.remove(i);
            }
        }
        let mut t = linhas.join("\n");
        if texto.ends_with('\n') && !t.is_empty() {
            t.push('\n');
        }
        gravar(&p, t.as_bytes())
    }

    pub fn marcar_tarefa(&self, arquivo: &str, linha: usize, bruto: &str, feita: bool) -> Res<()> {
        let (prefixo, _, resto) = partir_tarefa(bruto).ok_or("Isso não é um item de checklist")?;
        let resto = resto.split('✅').next().unwrap_or("").trim_end();
        let nova = if feita {
            format!("{prefixo}x] {resto} ✅ {}", Local::now().format("%Y-%m-%d"))
        } else {
            format!("{prefixo} ] {resto}")
        };
        self.trocar_linha(arquivo, linha, bruto, Some(nova))
    }

    pub fn apagar_tarefa(&self, arquivo: &str, linha: usize, bruto: &str) -> Res<()> {
        partir_tarefa(bruto).ok_or("Isso não é um item de checklist")?;
        self.trocar_linha(arquivo, linha, bruto, None)
    }

    pub fn mover_tarefa(&self, arquivo: &str, linha: usize, bruto: &str, jogo: &str) -> Res<()> {
        partir_tarefa(bruto).ok_or("Isso não é um item de checklist")?;
        // Copia antes de tirar: numa falha sobra repetido, nunca perdido.
        self.anexar_linha(Some(jogo), bruto.trim_start())?;
        self.trocar_linha(arquivo, linha, bruto, None)
    }

    /// Põe a transcrição abaixo do áudio numa página que já foi fechada.
    pub fn juntar_fala(&self, jogo: &str, sessao: &str, anexo: &str, texto: &str) -> Res<()> {
        let mut s = self.abrir_sessao(jogo, sessao)?;
        let marca = format!("![[{anexo}]]");
        let i = s.corpo.find(&marca).ok_or("Esse áudio não está mais na nota")? + marca.len();
        s.corpo.insert_str(i, &format!("\n{texto}\n"));
        self.salvar_sessao(jogo, sessao, &s)
    }

    /// Põe linhas no fim de uma página fechada, sem encostar no que já está escrito.
    pub fn juntar_no_fim(&self, jogo: &str, sessao: &str, texto: &str) -> Res<()> {
        let mut s = self.abrir_sessao(jogo, sessao)?;
        let antes = s.corpo.trim_end();
        s.corpo = if antes.is_empty() { format!("{texto}\n") } else { format!("{antes}\n\n{texto}\n") };
        self.salvar_sessao(jogo, sessao, &s)
    }

    /// Nomes próprios e termos do jogo, para a transcrição não os trocar.
    pub fn vocabulario(&self, jogo: &str) -> Res<String> {
        let j = self.jogo(jogo)?;
        let termos = std::iter::once(j.nome.clone())
            .chain(j.proximo.clone())
            .chain(j.sessoes.iter().take(8).map(|s| s.titulo.clone()))
            .chain(j.tarefas.iter().rev().take(15).map(|t| t.texto.clone()));
        let mut s = String::new();
        for t in termos {
            let t = sem_marcas(t.trim().trim_end_matches('.'));
            // O Whisper só aproveita umas 200 palavras curtas de contexto.
            if !t.is_empty() && !s.contains(&t) && s.len() + t.len() < 500 {
                s.push_str(&t);
                s.push_str(". ");
            }
        }
        Ok(s.trim_end().to_string())
    }

    // ---------------------------------------------------------------- anexos

    pub fn salvar_anexo(&self, prefixo: &str, ext: &str, dados: &[u8]) -> Res<String> {
        let ext: String = ext
            .chars()
            .filter(char::is_ascii_alphanumeric)
            .take(5)
            .collect::<String>()
            .to_lowercase();
        if !(eh_audio(&format!("a.{ext}"))
            || matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "gif" | "webp" | "avif" | "bmp"))
        {
            return Err("Só dá para anexar imagens e áudios".into());
        }
        if dados.is_empty() {
            return Err("O arquivo está vazio".into());
        }
        let base = format!("{} {}", nome_seguro(prefixo), Local::now().format("%Y-%m-%d %H%M%S"));
        let mut nome = format!("{base}.{ext}");
        let mut n = 2;
        while self.anexos().join(&nome).exists() {
            nome = format!("{base} {n}.{ext}");
            n += 1;
        }
        gravar(&self.anexos().join(&nome), dados)?;
        Ok(nome)
    }

    // ----------------------------------------------------------------- busca

    pub fn buscar(&self, termo: &str) -> Res<Vec<Achado>> {
        let alvo = dobrar(termo.trim());
        let mut v = vec![];
        if alvo.is_empty() {
            return Ok(v);
        }
        for j in self.biblioteca()?.jogos {
            for s in &j.sessoes {
                let corpo = self.abrir_sessao(&j.id, &s.id)?.corpo;
                if let Some(t) = trecho(&corpo, &alvo).or_else(|| {
                    dobrar(&s.titulo).contains(&alvo).then(|| s.resumo.chars().take(120).collect())
                }) {
                    v.push(Achado {
                        jogo: j.id.clone(),
                        sessao: Some(s.id.clone()),
                        titulo: s.titulo.clone(),
                        trecho: t,
                    });
                }
            }
            let notas = trecho(&j.notas, &alvo).or_else(|| {
                j.tarefas
                    .iter()
                    .filter(|t| t.sessao.is_none())
                    .find_map(|t| trecho(&t.texto, &alvo))
            });
            if let Some(t) = notas {
                v.push(Achado { jogo: j.id.clone(), sessao: None, titulo: j.nome.clone(), trecho: t });
            }
            if v.len() >= 40 {
                break;
            }
        }
        Ok(v)
    }
}

/// Sessões com tempo jogado. Página escrita sem jogar não cumpre combinado.
fn jogadas(j: &Jogo) -> u32 {
    j.sessoes.iter().filter(|s| s.minutos > 0).count() as u32
}

fn aplicar(doc: &mut Doc, d: &DadosJogo) {
    doc.set("nome", Some(d.nome.trim()));
    doc.set("status", Some(d.status.as_deref().unwrap_or("jogando")));
    doc.set("plataforma", d.plataforma.as_deref());
    doc.set("steam", d.steam.map(|s| s.to_string()).as_deref());
    doc.set("programa", d.programa.as_deref());
    doc.set("capa", d.capa.as_deref());
    doc.set("fundo", d.fundo.as_deref());
    doc.set("cor", d.cor.map(|c| c.to_string()).as_deref());
}

/// Minúsculas e sem acento, um caractere para cada caractere da entrada.
fn dobrar(s: &str) -> String {
    s.chars()
        .map(|c| match c.to_lowercase().next().unwrap_or(c) {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'ê' | 'è' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ô' | 'õ' | 'ò' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

fn trecho(texto: &str, alvo: &str) -> Option<String> {
    let texto = sem_marcas(&sem_embutidos(texto)).split_whitespace().collect::<Vec<_>>().join(" ");
    let dobrado = dobrar(&texto);
    let byte = dobrado.find(alvo)?;
    let pos = dobrado[..byte].chars().count();
    let ini = pos.saturating_sub(36);
    let s: String = texto.chars().skip(ini).take(120).collect();
    Some(if ini > 0 { format!("…{s}") } else { s })
}

#[cfg(test)]
mod testes {
    use super::*;

    fn cofre() -> (tempfile::TempDir, Cofre) {
        let t = tempfile::tempdir().unwrap();
        let c = Cofre::abrir(t.path().join("cofre")).unwrap();
        (t, c)
    }

    fn jogo(c: &Cofre, nome: &str) -> String {
        c.criar_jogo(&DadosJogo { nome: nome.into(), ..Default::default() }).unwrap()
    }

    #[test]
    fn frontmatter_preserva_o_que_nao_conhece() {
        let mut d = Doc::ler("---\ntags:\n  - rpg\ntitulo: \"a: \\\"b\\\"\"\n---\n\ncorpo\n---\nfim");
        assert_eq!(d.get("titulo").unwrap(), "a: \"b\"");
        d.set("minutos", Some("30"));
        d.set("titulo", Some("novo: c\\d"));
        let de_novo = Doc::ler(&d.texto());
        assert_eq!(de_novo.get("titulo").unwrap(), "novo: c\\d");
        assert_eq!(de_novo.corpo, "corpo\n---\nfim");
        assert!(d.texto().contains("tags:\n  - rpg"));
    }

    #[test]
    fn texto_sem_cabecalho_fica_igual() {
        for t in ["", "oi", "---\nsem fim", "a\n\n---\n\nb\n"] {
            assert_eq!(Doc::ler(t).texto(), t);
        }
    }

    #[test]
    fn sessao_vai_e_volta() {
        let (_t, c) = cofre();
        let j = jogo(&c, "Nier: Automata?");
        assert_eq!(j, "Nier Automata");
        let a = c.criar_sessao(&j, 95).unwrap();
        let b = c.criar_sessao(&j, 0).unwrap();
        assert_ne!(a, b);
        let mut s = c.abrir_sessao(&j, &a).unwrap();
        s.titulo = "Rota B".into();
        s.corpo = "\n# Oi\n\nMatei o **chefe**\n- [ ] voltar na torre\n![[x.png]] ![[v.webm]]\n".into();
        c.salvar_sessao(&j, &a, &s).unwrap();
        assert_eq!(c.abrir_sessao(&j, &a).unwrap().corpo, s.corpo);
        c.juntar_fala(&j, &a, "v.webm", "falei isso").unwrap();
        assert!(c.abrir_sessao(&j, &a).unwrap().corpo.ends_with("![[v.webm]]\nfalei isso\n\n"));
        assert!(c.juntar_fala(&j, &a, "outro.webm", "x").is_err());
        c.juntar_no_fim(&j, &a, "![[y.jpg]]").unwrap();
        assert!(c.abrir_sessao(&j, &a).unwrap().corpo.ends_with("falei isso\n\n![[y.jpg]]\n"));
        c.juntar_no_fim(&j, &b, "![[y.jpg]]").unwrap();
        assert_eq!(c.abrir_sessao(&j, &b).unwrap().corpo, "![[y.jpg]]\n");
        c.salvar_sessao(&j, &a, &s).unwrap();
        let g = c.jogo(&j).unwrap();
        assert_eq!(g.nome, "Nier: Automata?");
        let m = g.sessoes.iter().find(|x| x.id == a).unwrap();
        assert_eq!((m.minutos, m.audios, m.fotos.len()), (95, 1, 1));
        assert_eq!(m.resumo, "Oi. Matei o chefe");
        assert_eq!(g.tarefas[0].sessao.as_deref(), Some(a.as_str()));
    }

    #[test]
    fn tarefa_marca_desmarca_move_e_apaga() {
        let (_t, c) = cofre();
        let j = jogo(&c, "Celeste");
        c.nova_tarefa(None, "ver  isto https://exemplo.com/v?x=1", Some("a b.png")).unwrap();
        let t = c.biblioteca().unwrap().entrada[0].clone();
        assert_eq!(t.texto, "ver isto");
        assert_eq!(t.link.as_deref(), Some("https://exemplo.com/v?x=1"));
        assert_eq!(t.anexo.as_deref(), Some("a b.png"));
        c.mover_tarefa(&t.arquivo, t.linha, &t.bruto, &j).unwrap();
        assert!(c.biblioteca().unwrap().entrada.is_empty());
        let t = c.jogo(&j).unwrap().tarefas[0].clone();
        c.marcar_tarefa(&t.arquivo, t.linha, &t.bruto, true).unwrap();
        let f = c.jogo(&j).unwrap().tarefas[0].clone();
        assert!(f.feita && f.feita_em.is_some());
        c.marcar_tarefa(&f.arquivo, f.linha, &f.bruto, false).unwrap();
        assert_eq!(c.jogo(&j).unwrap().tarefas[0].bruto, t.bruto);
        c.apagar_tarefa(&t.arquivo, t.linha, &t.bruto).unwrap();
        assert!(c.jogo(&j).unwrap().tarefas.is_empty());
    }

    #[test]
    fn tarefa_e_achada_se_o_arquivo_mudou() {
        let (_t, c) = cofre();
        let j = jogo(&c, "Hades");
        c.nova_tarefa(Some(&j), "um", None).unwrap();
        let t = c.jogo(&j).unwrap().tarefas[0].clone();
        let p = c.raiz.join("Jogos/Hades/Para fazer.md");
        fs::write(&p, "# Lista\n\n- [ ] zero\n- [ ] um\n").unwrap();
        c.marcar_tarefa(&t.arquivo, t.linha, &t.bruto, true).unwrap();
        let v = c.jogo(&j).unwrap().tarefas;
        assert!(!v[0].feita && v[1].feita);
        assert!(c.marcar_tarefa(&t.arquivo, 0, "- [ ] sumiu", true).is_err());
    }

    #[test]
    fn foco_conta_so_as_sessoes_do_combinado() {
        let (_t, c) = cofre();
        let a = jogo(&c, "Hades");
        let b = jogo(&c, "Celeste");
        let velha = c.criar_sessao(&a, 10).unwrap();
        let mut s = c.abrir_sessao(&a, &velha).unwrap();
        s.data = "2020-01-01T10:00".into();
        c.salvar_sessao(&a, &velha, &s).unwrap();
        assert!(c.biblioteca().unwrap().foco.is_none());
        c.focar(Some(&a), 3, "").unwrap();
        c.criar_sessao(&a, 10).unwrap();
        c.criar_sessao(&a, 0).unwrap();
        c.criar_sessao(&b, 10).unwrap();
        let f = c.biblioteca().unwrap().foco.unwrap();
        assert_eq!((f.jogo.as_str(), f.meta, f.feitas), ("Hades", 3, 1));
        c.focar(Some(&a), 5, "").unwrap();
        assert_eq!(c.biblioteca().unwrap().foco.unwrap().feitas, 0);
        c.focar(None, 0, "zerei").unwrap();
        assert!(c.biblioteca().unwrap().foco.is_none());
        let t = fs::read_to_string(c.raiz.join("Foco.md")).unwrap();
        assert!(t.contains("comecei Hades, 3 sessões\n") && t.contains("parei com Hades (zerei)\n"), "{t}");
        assert!(c.focar(Some("nada"), 3, "").is_err());
    }

    #[test]
    fn terminar_grava_pagina_passo_e_tarefa() {
        let (_t, c) = cofre();
        let j = jogo(&c, "Hades");
        c.nova_tarefa(Some(&j), "Vencer a Meg", None).unwrap();
        assert_eq!(c.vocabulario(&j).unwrap(), "Hades. Vencer a Meg.");
        c.salvar_notas(&j, "minhas notas").unwrap();
        let ruim = Fim { data: Some("ontem".into()), minutos: 5, ..Default::default() };
        assert!(c.terminar_sessao(&j, &ruim).is_err());
        assert!(c.jogo(&j).unwrap().sessoes.is_empty());
        let f = Fim {
            data: Some("2026-01-02T21:30".into()),
            minutos: 40,
            objetivo: "Vencer a Meg".into(),
            cumprido: Some("sim".into()),
            como_foi: Some("tensa".into()),
            corpo: "Foi por pouco".into(),
            proximo: "Falar com Aquiles".into(),
        };
        let id = c.terminar_sessao(&j, &f).unwrap();
        let g = c.jogo(&j).unwrap();
        assert!(g.tarefas[0].feita);
        assert_eq!(g.proximo.as_deref(), Some("Falar com Aquiles"));
        assert_eq!(g.sessoes[0].data, "2026-01-02T21:30");
        assert_eq!(g.notas, "minhas notas");
        let s = c.abrir_sessao(&j, &id).unwrap();
        assert_eq!(s.como_foi.as_deref(), Some("tensa"));
        assert_eq!((s.minutos, s.corpo.as_str()), (40, "> Fui para: Vencer a Meg, e consegui\n\nFoi por pouco\n"));
        // Editar a ficha não pode apagar o próximo passo.
        c.editar_jogo(&j, &DadosJogo { nome: "Hades".into(), ..Default::default() }).unwrap();
        assert!(c.jogo(&j).unwrap().proximo.is_some());
    }

    #[test]
    fn nao_escapa_do_cofre() {
        let (_t, c) = cofre();
        for ruim in ["..", "../x", "a/b", "a\\b", "C:x", "", ".", "C:\\x"] {
            assert!(c.dir_jogo(ruim).is_err(), "{ruim}");
            assert!(c.caminho_sessao("ok", ruim).is_err(), "{ruim}");
        }
        assert!(c.relativo("Jogos/../../fora.md").is_err());
        assert!(c.salvar_anexo("a", "exe", b"x").is_err());
        assert_eq!(nome_seguro("CON"), "CON_");
        assert_eq!(nome_seguro("..."), "Sem nome");
    }

    #[test]
    fn busca_ignora_acento() {
        let (_t, c) = cofre();
        let j = jogo(&c, "Elden Ring");
        let s = c.criar_sessao(&j, 0).unwrap();
        let mut a = c.abrir_sessao(&j, &s).unwrap();
        a.corpo = "Achei a maldição do dragão".into();
        c.salvar_sessao(&j, &s, &a).unwrap();
        let r = c.buscar("MALDICAO").unwrap();
        assert_eq!(r.len(), 1);
        assert!(r[0].trecho.contains("maldição"));
        assert!(c.buscar("  ").unwrap().is_empty());
    }
}
