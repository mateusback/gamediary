mod bandeja;
mod caderno;
mod cofre;
mod idioma;
mod link;
mod momento;
mod programas;
mod steam;
mod steam_local;
mod voz;
mod xbox;

use cofre::{gravar, Achado, Biblioteca, Cofre, DadosJogo, Fim, Res, SessaoAberta};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

/// Nome do jogo sendo jogado, para o overlay da live. Vazio: nenhum.
struct Jogando(Mutex<String>);

/// O overlay carrega este arquivo como script: funciona de um HTML local, sem
/// servidor. O horário deixa ele perceber que o Gamediary foi fechado à força.
fn gravar_jogando(app: &AppHandle, nome: &str) -> Res<()> {
    let quando = chrono::Utc::now().timestamp_millis();
    let dados = serde_json::json!({ "jogo": nome, "quando": quando });
    let p = arquivo_config(app)?.with_file_name("jogando.js");
    gravar(&p, format!("window.gamediary = {dados}\n").as_bytes())
}

#[tauri::command(async)]
fn jogando(app: AppHandle, estado: State<Jogando>, nome: String) -> Res<()> {
    let mut atual = estado.0.lock().unwrap_or_else(|e| e.into_inner());
    *atual = nome;
    gravar_jogando(&app, &atual)
}

/// Os testes não procuram versão nova, a não ser quando é isso que testam.
fn sem_atualizar() -> bool {
    std::env::var_os("GAMEDIARY_CONFIG").is_some() && std::env::var_os("GAMEDIARY_ATUALIZAR").is_none()
}

#[tauri::command]
async fn procurar_atualizacao(app: AppHandle) -> Res<Option<String>> {
    use tauri_plugin_updater::UpdaterExt;
    if sem_atualizar() {
        return Ok(None);
    }
    let nova = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(nova.map(|n| n.version))
}

/// Baixa, confere a assinatura e abre o instalador, que fecha e reabre o app.
#[tauri::command]
async fn atualizar(app: AppHandle) -> Res<()> {
    use tauri_plugin_updater::UpdaterExt;
    let falha = |e: tauri_plugin_updater::Error| format!("Não consegui atualizar: {e}");
    let Some(nova) = app.updater().map_err(falha)?.check().await.map_err(falha)? else {
        return Ok(());
    };
    let instalador = nova.download(|_, _| {}, || {}).await.map_err(falha)?;
    // O teste vai até aqui: não instala nada no PC de quem testa.
    if std::env::var_os("GAMEDIARY_CONFIG").is_some() {
        return Err(format!("teste: {} bytes conferidos", instalador.len()));
    }
    nova.install(instalador).map_err(falha)
}

/// O cadeado também põe as gravações em fila, uma de cada vez.
struct Estado(Mutex<Cofre>);

impl Estado {
    fn com<T>(&self, f: impl FnOnce(&Cofre) -> Res<T>) -> Res<T> {
        f(&self.0.lock().unwrap_or_else(|e| e.into_inner()))
    }
}

type E<'a> = State<'a, Estado>;

#[tauri::command(async)]
fn biblioteca(e: E) -> Res<Biblioteca> {
    e.com(|c| c.biblioteca())
}

#[tauri::command(async)]
fn criar_jogo(e: E, dados: DadosJogo) -> Res<String> {
    e.com(|c| c.criar_jogo(&dados))
}

#[tauri::command(async)]
fn editar_jogo(e: E, id: String, dados: DadosJogo) -> Res<()> {
    e.com(|c| c.editar_jogo(&id, &dados))
}

#[tauri::command(async)]
fn salvar_notas(e: E, id: String, notas: String) -> Res<()> {
    e.com(|c| c.salvar_notas(&id, &notas))
}

#[tauri::command(async)]
fn criar_sessao(e: E, jogo: String, minutos: u32) -> Res<String> {
    e.com(|c| c.criar_sessao(&jogo, minutos))
}

#[tauri::command(async)]
fn abrir_sessao(e: E, jogo: String, id: String) -> Res<SessaoAberta> {
    e.com(|c| c.abrir_sessao(&jogo, &id))
}

#[tauri::command(async)]
fn salvar_sessao(e: E, jogo: String, id: String, sessao: SessaoAberta) -> Res<()> {
    e.com(|c| c.salvar_sessao(&jogo, &id, &sessao))
}

/// Vai para a Lixeira do Windows, nunca apaga de vez.
#[tauri::command(async)]
fn apagar(e: E, jogo: String, sessao: Option<String>) -> Res<()> {
    e.com(|c| {
        let p = match &sessao {
            Some(s) => c.caminho_sessao(&jogo, s)?,
            None => c.dir_jogo(&jogo)?,
        };
        trash::delete(p).map_err(|e| format!("Não consegui mandar para a Lixeira: {e}"))
    })
}

#[tauri::command(async)]
fn focar(e: E, jogo: Option<String>, meta: u32, motivo: String) -> Res<()> {
    e.com(|c| c.focar(jogo.as_deref(), meta, &motivo))
}

#[tauri::command(async)]
fn definir_proximo(e: E, id: String, passo: String) -> Res<()> {
    e.com(|c| c.definir_proximo(&id, &passo))
}

#[tauri::command(async)]
fn terminar_sessao(e: E, jogo: String, fim: Fim) -> Res<String> {
    e.com(|c| c.terminar_sessao(&jogo, &fim))
}

#[tauri::command(async)]
fn steam_instalados() -> Vec<steam_local::Instalado> {
    steam_local::instalados()
}

#[tauri::command(async)]
fn steam_rodando() -> u32 {
    steam_local::rodando()
}

/// Os programas de jogo que a página pediu para vigiar, e quais estavam abertos na última volta.
#[derive(Default)]
struct Vigiados {
    pedidos: Vec<String>,
    abertos: Vec<String>,
}

/// Troca a lista vigiada e já diz quais estão abertos.
#[tauri::command(async)]
fn vigiar_programas(v: State<Mutex<Vigiados>>, lista: Vec<String>) -> Vec<String> {
    let abertos = programas::abertos(&lista);
    *v.lock().unwrap_or_else(|e| e.into_inner()) = Vigiados { pedidos: lista, abertos: abertos.clone() };
    abertos
}

#[tauri::command(async)]
fn programas_abertos() -> Vec<programas::Janela> {
    programas::janelas()
}

#[tauri::command(async)]
fn notificar(app: AppHandle, titulo: String, texto: String) -> Res<()> {
    use tauri_plugin_notification::NotificationExt;
    if std::env::var_os("GAMEDIARY_STEAM").is_some() {
        return Ok(());
    }
    app.notification().builder().title(titulo).body(texto).show().map_err(|e| e.to_string())
}

/// Traz a janela para a frente quando o jogo fecha.
#[tauri::command(async)]
fn chamar(app: AppHandle) {
    mostrar(&app);
}

#[tauri::command(async)]
fn nova_tarefa(e: E, jogo: Option<String>, texto: String, anexo: Option<String>) -> Res<()> {
    e.com(|c| c.nova_tarefa(jogo.as_deref(), &texto, anexo.as_deref()))
}

#[tauri::command(async)]
fn marcar_tarefa(e: E, arquivo: String, linha: usize, bruto: String, feita: bool) -> Res<()> {
    e.com(|c| c.marcar_tarefa(&arquivo, linha, &bruto, feita))
}

#[tauri::command(async)]
fn apagar_tarefa(e: E, arquivo: String, linha: usize, bruto: String) -> Res<()> {
    e.com(|c| c.apagar_tarefa(&arquivo, linha, &bruto))
}

#[tauri::command(async)]
fn mover_tarefa(e: E, arquivo: String, linha: usize, bruto: String, jogo: String) -> Res<()> {
    e.com(|c| c.mover_tarefa(&arquivo, linha, &bruto, &jogo))
}

#[tauri::command(async)]
fn buscar(e: E, termo: String) -> Res<Vec<Achado>> {
    e.com(|c| c.buscar(&termo))
}

/// Recebe os bytes crus do arquivo, sem passar por JSON.
#[tauri::command(async)]
fn salvar_anexo(e: E, request: Request<'_>) -> Res<String> {
    let InvokeBody::Raw(dados) = request.body() else {
        return Err("Anexo inválido".into());
    };
    let cab = |n: &str| {
        request.headers().get(n).and_then(|v| v.to_str().ok()).unwrap_or("").to_string()
    };
    e.com(|c| c.salvar_anexo(&cab("x-prefixo"), &cab("x-ext"), dados))
}

/// Busca a prévia no site do link. Fora do cadeado, para não travar o diário.
#[tauri::command(async)]
fn buscar_previa(e: E, url: String) -> Res<link::Previa> {
    let raiz = e.com(|c| Ok(c.raiz.clone()))?;
    link::buscar(&raiz, &url)
}

/// As prévias já guardadas, sem internet.
#[tauri::command(async)]
fn previas_guardadas(e: E, urls: Vec<String>) -> Res<Vec<Option<link::Previa>>> {
    let raiz = e.com(|c| Ok(c.raiz.clone()))?;
    Ok(urls.iter().map(|u| link::guardada(&raiz, u)).collect())
}

#[tauri::command(async)]
fn esquecer_previa(e: E, url: String) -> Res<()> {
    let raiz = e.com(|c| Ok(c.raiz.clone()))?;
    link::esquecer(&raiz, &url)
}

#[tauri::command(async)]
fn steam_buscar(termo: String) -> Res<Vec<steam::JogoSteam>> {
    steam::buscar(&termo)
}

#[derive(serde::Serialize)]
struct Artes {
    capa: Option<String>,
    fundo: Option<String>,
    cor: Option<u16>,
}

#[tauri::command(async)]
fn steam_artes(e: E, id: u32) -> Res<Artes> {
    salvar_artes(e, &id.to_string(), steam::artes(id))
}

#[tauri::command(async)]
fn xbox_buscar(termo: String) -> Res<Vec<xbox::JogoXbox>> {
    xbox::buscar(&termo)
}

#[tauri::command(async)]
fn xbox_artes(e: E, id: String) -> Res<Artes> {
    let artes = xbox::artes(&id)?;
    salvar_artes(e, &id, artes)
}

fn salvar_artes(e: E, id: &str, (capa, fundo): (Option<Vec<u8>>, Option<Vec<u8>>)) -> Res<Artes> {
    let cor = capa.as_deref().or(fundo.as_deref()).and_then(steam::matiz);
    let salvar = |p: &str, b: Option<Vec<u8>>| match b {
        Some(b) => e.com(|c| c.salvar_anexo(p, "jpg", &b)).map(Some),
        None => Ok(None),
    };
    Ok(Artes {
        capa: salvar(&format!("capa {id}"), capa)?,
        fundo: salvar(&format!("fundo {id}"), fundo)?,
        cor,
    })
}

#[tauri::command(async)]
fn cor_do_anexo(e: E, nome: String) -> Res<Option<u16>> {
    if nome.contains(['/', '\\', ':']) {
        return Err("Nome inválido".into());
    }
    let p = e.com(|c| Ok(c.anexos().join(&nome)))?;
    Ok(std::fs::read(p).ok().and_then(|b| steam::matiz(&b)))
}

#[tauri::command(async)]
fn abrir_pasta(e: E) -> Res<()> {
    let p = e.com(|c| Ok(c.raiz.clone()))?;
    tauri_plugin_opener::open_path(p, None::<&str>).map_err(|e| e.to_string())
}

/// Abre o jogo pela Steam. Só o número entra no endereço.
#[tauri::command(async)]
fn jogar_steam(id: u32) -> Res<()> {
    if steam_local::simular(id) {
        return Ok(());
    }
    tauri_plugin_opener::open_url(format!("steam://rungameid/{id}"), None::<&str>)
        .map_err(|e| format!("Não consegui abrir a Steam: {e}"))
}

#[tauri::command(async)]
fn juntar_no_fim(e: E, jogo: String, sessao: String, texto: String) -> Res<()> {
    e.com(|c| c.juntar_no_fim(&jogo, &sessao, &texto))
}

#[tauri::command(async)]
fn juntar_fala(e: E, jogo: String, sessao: String, anexo: String, texto: String) -> Res<()> {
    e.com(|c| c.juntar_fala(&jogo, &sessao, &anexo, &texto))
}

#[tauri::command(async)]
fn voz_pronta(app: AppHandle) -> Res<bool> {
    Ok(voz::pronta(&pasta_modelos(&app)?))
}

#[tauri::command(async)]
fn voz_baixar(app: AppHandle) -> Res<()> {
    voz::baixar(&pasta_modelos(&app)?, |pct| {
        let _ = app.emit("voz-baixando", pct);
    })
}

/// Recebe um WAV de 16 kHz e devolve o que foi falado.
#[tauri::command(async)]
fn transcrever(app: AppHandle, e: E, request: Request<'_>) -> Res<String> {
    let InvokeBody::Raw(wav) = request.body() else {
        return Err("Áudio inválido".into());
    };
    let ler = |chave: &str| {
        let v = request.headers().get(chave).and_then(|v| v.to_str().ok()).unwrap_or("");
        percent_encoding::percent_decode_str(v).decode_utf8_lossy().into_owned()
    };
    let (jogo, nome) = (ler("x-jogo"), ler("x-nome"));
    let dicas = e.com(|c| Ok(c.vocabulario(&jogo).unwrap_or_default()))?;
    let motor = app.path().resource_dir().map_err(|e| e.to_string())?.join("whisper");
    voz::transcrever(&motor, &pasta_modelos(&app)?, wav, &dicas, |pct| {
        let _ = app.emit("voz-andou", (&nome, pct));
    })
}

fn pasta_modelos(app: &AppHandle) -> Res<PathBuf> {
    Ok(match std::env::var_os("GAMEDIARY_MODELOS") {
        Some(d) => PathBuf::from(d),
        None => app.path().app_local_data_dir().map_err(|e| e.to_string())?.join("modelos"),
    })
}

fn arquivo_config(app: &AppHandle) -> Res<PathBuf> {
    // GAMEDIARY_CONFIG isola os testes do diário de verdade.
    let dir = match std::env::var_os("GAMEDIARY_CONFIG") {
        Some(d) => PathBuf::from(d),
        None => app.path().app_config_dir().map_err(|e| e.to_string())?,
    };
    Ok(dir.join("pasta.txt"))
}

fn liberar_anexos(app: &AppHandle, c: &Cofre) -> Res<()> {
    app.asset_protocol_scope()
        .allow_directory(c.anexos(), false)
        .map_err(|e| e.to_string())
}

#[tauri::command(async)]
fn trocar_pasta(app: AppHandle, e: E, pasta: String) -> Res<()> {
    let novo = Cofre::abrir(Path::new(&pasta).to_path_buf())?;
    liberar_anexos(&app, &novo)?;
    gravar(&arquivo_config(&app)?, pasta.as_bytes())?;
    *e.0.lock().unwrap_or_else(|e| e.into_inner()) = novo;
    Ok(())
}

#[tauri::command(async)]
fn esconder(app: AppHandle) -> Res<()> {
    match app.get_webview_window("main") {
        Some(w) => w.hide().map_err(|e| e.to_string()),
        None => Ok(()),
    }
}

#[tauri::command(async)]
fn com_windows() -> bool {
    bandeja::com_windows()
}

#[tauri::command(async)]
fn mudar_com_windows(app: AppHandle, sim: bool) -> Res<()> {
    bandeja::mudar_inicio(&app, sim).map_err(|e| format!("Não consegui mudar o início com o Windows: {e}"))
}

#[tauri::command(async)]
fn mudar_idioma(app: AppHandle, ingles: bool) {
    idioma::mudar(ingles);
    bandeja::traduzir(&app);
}

const ATALHOS: [&str; 3] = ["print", "anotar", "caderno"];

/// Os atalhos que valem no Windows inteiro, na ordem de `ATALHOS`. Zero ou nenhum: desligado.
#[derive(Default)]
struct Atalhos {
    todos: Mutex<[Option<Shortcut>; 3]>,
    /// À parte, porque quem recebe a tecla não pode esperar por uma troca em andamento.
    ids: [std::sync::atomic::AtomicU32; 3],
}

/// Troca um atalho; vazio desliga. Quem guarda a escolha é a página.
#[tauri::command(async)]
fn mudar_atalho(app: AppHandle, atalhos: State<Atalhos>, qual: String, atalho: String) -> Res<()> {
    use std::sync::atomic::Ordering;
    let invalido = "Essa tecla não serve de atalho";
    let n = ATALHOS.iter().position(|a| *a == qual).ok_or(invalido)?;
    let novo = match atalho.as_str() {
        "" => None,
        a => Some(a.parse::<Shortcut>().map_err(|_| invalido)?),
    };
    let mut todos = atalhos.todos.lock().unwrap_or_else(|e| e.into_inner());
    if todos[n] == novo {
        return Ok(());
    }
    if novo.is_some() && todos.contains(&novo) {
        return Err("Esse atalho já está em uso no Gamediary. Escolha outro".into());
    }
    if let Some(a) = todos[n].take() {
        let _ = app.global_shortcut().unregister(a);
    }
    atalhos.ids[n].store(novo.map_or(0, |a| a.id()), Ordering::Relaxed);
    if let Some(a) = novo {
        app.global_shortcut()
            .register(a)
            .map_err(|_| "Outro programa já usa esse atalho. Escolha outro")?;
        todos[n] = Some(a);
    }
    Ok(())
}

/// O mesmo que apertar o atalho do caderno.
#[tauri::command(async)]
fn caderno_abrir(app: AppHandle) {
    caderno::apertou(&app);
}

#[tauri::command(async)]
fn caderno_preparar(app: AppHandle) -> Res<()> {
    caderno::preparar(&app).map(|_| ())
}

#[tauri::command(async)]
fn caderno_aberto(app: AppHandle) -> bool {
    caderno::aberto(&app)
}

#[tauri::command(async)]
fn caderno_fechar(app: AppHandle) {
    caderno::fechar(&app, false);
}

#[tauri::command(async)]
fn caderno_sumir(app: AppHandle) {
    caderno::sumir(&app);
}

/// O mesmo que apertar o atalho, para experimentar de dentro do app.
#[tauri::command(async)]
fn momento_tirar(app: AppHandle) {
    momento::apertou(&app);
}

#[tauri::command(async)]
fn momento_telas() -> Vec<momento::Tela> {
    momento::telas()
}

#[tauri::command]
fn momento_mudar_tela(app: AppHandle, id: String) {
    momento::mudar_tela(&app, id);
}

#[tauri::command(async)]
fn momento_preparar(app: AppHandle) -> Res<()> {
    momento::preparar(&app).map(|_| ())
}

#[tauri::command(async)]
fn momento_perguntar(app: AppHandle, pergunta: String) -> Res<bool> {
    momento::perguntar(&app, pergunta)
}

#[tauri::command(async)]
fn momento_pergunta(app: AppHandle) -> Option<String> {
    momento::pergunta(&app)
}

#[tauri::command(async)]
fn momento_quadro(app: AppHandle) -> tauri::ipc::Response {
    tauri::ipc::Response::new(momento::quadro(&app))
}

/// Guarda o print em Anexos e devolve o nome do arquivo.
#[tauri::command(async)]
fn momento_foto(app: AppHandle, e: E) -> Res<String> {
    let jpeg = momento::jpeg(&app)?;
    e.com(|c| c.salvar_anexo("Foto", "jpg", &jpeg))
}

#[tauri::command(async)]
fn momento_fim(app: AppHandle) {
    momento::fim(&app);
}

#[tauri::command]
fn sair(app: AppHandle) {
    app.exit(0);
}

/// Primeira vez que esta versão abre. Na primeira de todas, liga o início com o Windows.
fn versao_nova(app: &AppHandle) -> bool {
    let Ok(p) = arquivo_config(app).map(|p| p.with_file_name("versao.txt")) else {
        return false;
    };
    let antes = std::fs::read_to_string(&p).ok();
    if antes.as_deref() == Some(env!("CARGO_PKG_VERSION")) {
        return false;
    }
    let de_verdade = std::env::var_os("GAMEDIARY_CONFIG").is_none() && !cfg!(debug_assertions);
    if antes.is_none() && de_verdade {
        let _ = bandeja::abrir_com_windows(true);
    }
    let _ = gravar(&p, env!("CARGO_PKG_VERSION").as_bytes());
    true
}

fn mostrar(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn run() {
    let mut app = tauri::Builder::default();
    // O teste abre o próprio app mesmo com o de verdade em uso.
    if std::env::var_os("GAMEDIARY_CONFIG").is_none() {
        app = app.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|a| a == bandeja::ESCONDIDO) {
                mostrar(app);
            }
        }));
    }
    app
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, qual, ev| {
                    if ev.state() != ShortcutState::Pressed {
                        return;
                    }
                    let id = qual.id();
                    let n = app.state::<Atalhos>().ids.iter().position(|a| a.load(std::sync::atomic::Ordering::Relaxed) == id);
                    // Fora daqui: copiar a tela ou criar uma janela seguraria o app inteiro.
                    let h = app.clone();
                    match n.map(|n| ATALHOS[n]) {
                        Some("anotar") => {
                            mostrar(app);
                            let _ = app.emit("captura", ());
                        }
                        Some("caderno") => drop(std::thread::spawn(move || caderno::apertou(&h))),
                        Some(_) => drop(std::thread::spawn(move || momento::apertou(&h))),
                        None => {}
                    }
                })
                .build(),
        )
        .setup(|app| {
            let h = app.handle();
            let padrao = || -> Res<PathBuf> {
                Ok(h.path().document_dir().map_err(|e| e.to_string())?.join("Gamediary"))
            };
            let salva = std::fs::read_to_string(arquivo_config(h)?)
                .ok()
                .map(|s| PathBuf::from(s.trim()))
                .filter(|p| p.is_dir());
            let c = Cofre::abrir(match salva {
                Some(p) => p,
                None => padrao()?,
            })?;
            liberar_anexos(h, &c)?;
            app.manage(Estado(Mutex::new(c)));
            app.manage(Jogando(Mutex::new(String::new())));
            app.manage(Mutex::new(Vigiados::default()));
            app.manage(momento::Momento::default());
            app.manage(caderno::Caderno::default());
            app.manage(Atalhos::default());
            let _ = gravar_jogando(h, "");
            // Depois de atualizar, a janela aparece mesmo que o app tivesse aberto escondido.
            let nova = versao_nova(h);
            bandeja::criar(app)?;
            if nova || !std::env::args().any(|a| a == bandeja::ESCONDIDO) {
                mostrar(h);
            }
            // Em Rust porque o relógio da página quase para com a janela minimizada.
            let vigia = h.clone();
            std::thread::spawn(move || {
                let mut antes = steam_local::rodando();
                for volta in 1u64.. {
                    std::thread::sleep(std::time::Duration::from_secs(2));
                    let id = steam_local::rodando();
                    if id != antes {
                        antes = id;
                        let _ = vigia.emit("steam", id);
                    }
                    {
                        let v = vigia.state::<Mutex<Vigiados>>();
                        let mut v = v.lock().unwrap_or_else(|e| e.into_inner());
                        let agora = programas::abertos(&v.pedidos);
                        if agora != v.abertos {
                            v.abertos = agora;
                            let _ = vigia.emit("programas", &v.abertos);
                        }
                    }
                    // Sinal de vida para o overlay, a cada 30 segundos.
                    if volta % 15 == 0 {
                        let e = vigia.state::<Jogando>();
                        let nome = e.0.lock().unwrap_or_else(|e| e.into_inner());
                        let _ = gravar_jogando(&vigia, &nome);
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            biblioteca, criar_jogo, editar_jogo, salvar_notas, criar_sessao, abrir_sessao,
            salvar_sessao, apagar, nova_tarefa, marcar_tarefa, apagar_tarefa, mover_tarefa,
            buscar, salvar_anexo, steam_buscar, steam_artes, cor_do_anexo, abrir_pasta,
            jogar_steam, trocar_pasta, focar, definir_proximo, terminar_sessao, steam_instalados,
            steam_rodando, notificar, chamar, voz_pronta, voz_baixar, transcrever, juntar_fala,
            jogando, procurar_atualizacao, atualizar, esconder, sair, mudar_idioma,
            com_windows, mudar_com_windows, buscar_previa, previas_guardadas, esquecer_previa,
            vigiar_programas, programas_abertos, xbox_buscar, xbox_artes, juntar_no_fim,
            mudar_atalho, momento_tirar, momento_preparar, momento_quadro, momento_foto, momento_fim,
            momento_perguntar, momento_pergunta, momento_telas, momento_mudar_tela,
            caderno_abrir, caderno_preparar, caderno_aberto, caderno_fechar, caderno_sumir
        ])
        .build(tauri::generate_context!())
        .expect("erro ao abrir o Gamediary")
        .run(|app, ev| {
            if let tauri::RunEvent::Exit = ev {
                let _ = gravar_jogando(app, "");
            }
        });
}
