//! Fala para texto com o whisper.cpp, no próprio PC. A internet só é usada
//! uma vez, para baixar o modelo.

use crate::cofre::Res;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

const MODELO: &str = "ggml-small-q8_0.bin";
const TAMANHO: u64 = 264_464_607;
const SHA256: &str = "49c8fb02b65e6049d5fa6c04f81f53b867b5ec9540406812c643f177317f779f";
const URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q8_0.bin";

/// Um de cada vez: dois juntos só disputariam o processador.
static VEZ: Mutex<()> = Mutex::new(());

pub fn pronta(pasta: &Path) -> bool {
    fs::metadata(pasta.join(MODELO)).is_ok_and(|m| m.len() == TAMANHO)
}

pub fn baixar(pasta: &Path, progresso: impl Fn(u32)) -> Res<()> {
    let _vez = VEZ.lock().unwrap_or_else(|e| e.into_inner());
    if pronta(pasta) {
        return Ok(());
    }
    fs::create_dir_all(pasta).map_err(|e| format!("Não consegui criar a pasta do modelo: {e}"))?;
    let parcial = pasta.join(format!("{MODELO}.parte"));
    let r = copiar(&parcial, progresso);
    if r.is_err() {
        let _ = fs::remove_file(&parcial);
        return r;
    }
    fs::rename(&parcial, pasta.join(MODELO)).map_err(|e| format!("Não consegui guardar o modelo: {e}"))
}

fn copiar(destino: &Path, progresso: impl Fn(u32)) -> Res<()> {
    let rede = |_| "O download parou. Confira a internet e tente de novo".to_string();
    let agente: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_recv_body(Some(Duration::from_secs(3600)))
        .build()
        .into();
    let mut resposta = agente.get(URL).call().map_err(|_| rede(()))?;
    let mut corpo = resposta.body_mut().with_config().limit(TAMANHO + 1).reader();
    let disco = |e| format!("Não consegui gravar o modelo, veja o espaço em disco: {e}");
    let mut arq = fs::File::create(destino).map_err(disco)?;
    let mut soma = Sha256::new();
    let mut bloco = vec![0u8; 256 * 1024];
    let (mut lidos, mut antes) = (0u64, 0u32);
    loop {
        let n = corpo.read(&mut bloco).map_err(|_| rede(()))?;
        if n == 0 {
            break;
        }
        arq.write_all(&bloco[..n]).map_err(disco)?;
        soma.update(&bloco[..n]);
        lidos += n as u64;
        let pct = (lidos * 100 / TAMANHO) as u32;
        if pct != antes {
            antes = pct;
            progresso(pct.min(100));
        }
    }
    let hash: String = soma.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if hash != SHA256 {
        return Err("O download veio incompleto. Tente de novo".into());
    }
    Ok(())
}

/// O motor avisa a cada trecho lido. Como conta sobre a fala sem os silêncios, pode passar de 100.
fn andamento(linha: &str) -> Option<u32> {
    let n = linha.split("progress =").nth(1)?.trim().trim_end_matches('%');
    n.parse::<u32>().ok().map(|n| n.min(100))
}

/// `progresso` recebe zero quando chega a vez deste áudio.
pub fn transcrever(motor: &Path, modelos: &Path, wav: &[u8], dicas: &str, progresso: impl Fn(u32)) -> Res<String> {
    let _vez = VEZ.lock().unwrap_or_else(|e| e.into_inner());
    progresso(0);
    // O Whisper não aceita o prefixo `\\?\` que o Tauri usa nos caminhos.
    let motor = motor.to_string_lossy().trim_start_matches(r"\\?\").to_string();
    let motor = Path::new(&motor);
    let tmp = std::env::temp_dir().join(format!("gamediary-{}.wav", std::process::id()));
    fs::write(&tmp, wav).map_err(|e| format!("Não consegui preparar o áudio: {e}"))?;
    // Deixa folga para o jogo e o resto do PC.
    let nucleos = std::thread::available_parallelism().map_or(4, |n| (n.get() / 2).clamp(1, 8));
    const SEM_JANELA: u32 = 0x0800_0000;
    const PRIORIDADE_BAIXA: u32 = 0x0000_4000;
    let filho = Command::new(motor.join("whisper-cli.exe"))
        .arg("-m").arg(modelos.join(MODELO))
        .arg("-f").arg(&tmp)
        .args(["-l", crate::idioma::tx("pt", "en"), "-nt", "-np", "-pp", "-sns", "-t", &nucleos.to_string()])
        // Sem o detector de voz, o Whisper inventa frases no silêncio.
        .args(["--vad", "-vp", "200", "-vm"]).arg(motor.join("silero.bin"))
        .args(["--prompt", dicas])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(SEM_JANELA | PRIORIDADE_BAIXA)
        .spawn();
    let saida = filho.and_then(|mut f| {
        let avisos = f.stderr.take();
        std::thread::scope(|s| {
            // Lido à parte: um cano cheio travaria o motor.
            let texto = s.spawn(move || f.wait_with_output());
            for l in avisos.into_iter().flat_map(|a| BufReader::new(a).split(b'\n')).map_while(Result::ok) {
                if let Some(n) = andamento(&String::from_utf8_lossy(&l)) {
                    progresso(n);
                }
            }
            texto.join().unwrap_or_else(|_| Err(std::io::Error::other("o leitor parou")))
        })
    });
    let _ = fs::remove_file(&tmp);
    let saida = saida.map_err(|e| format!("Não consegui abrir o reconhecimento de voz: {e}"))?;
    if !saida.status.success() {
        return Err("O reconhecimento de voz falhou nesse áudio. A gravação continua guardada".into());
    }
    Ok(String::from_utf8_lossy(&saida.stdout).split_whitespace().collect::<Vec<_>>().join(" "))
}

#[cfg(test)]
mod testes {
    use super::andamento;

    #[test]
    fn le_o_andamento_do_motor() {
        assert_eq!(andamento("whisper_print_progress_callback: progress =  46%\r"), Some(46));
        assert_eq!(andamento("whisper_print_progress_callback: progress = 389%\r"), Some(100));
        assert_eq!(andamento("read_audio_data: reading audio data"), None);
    }
}
