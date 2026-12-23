# Gamediary: como funciona e como desenvolver

Um jogo por vez, com um diário para lembrar onde você parou. Para Windows. O núcleo é em Rust (Tauri 2) e a interface em Svelte.
As notas são arquivos Markdown comuns, então a mesma pasta abre no Obsidian.

## Usar

    npm install
    npm run app          # abre em modo de desenvolvimento
    npm run instalador   # gera o instalador em <target>/release/bundle/nsis

O diário fica em `Documentos/Gamediary`. Dá para trocar a pasta em Configurações.

## Como funciona

1. **Escolher.** O app lê os jogos instalados pela Steam e mostra três, com o motivo de cada um.
2. **Combinar.** O escolhido vira o jogo da vez por 3, 5 ou 10 sessões, com um primeiro passo.
3. **Jogar.** O tempo conta enquanto o jogo está aberto na Steam. Links e ideias ficam guardados.
4. **Fechar.** Ao sair do jogo o app volta com três perguntas; a última é por onde começar da próxima vez.
5. **Decidir de novo.** Cumprido o combinado: continuar, marcar como zerado ou escolher outro.

Áudios viram texto no próprio PC, com o Whisper. No primeiro uso o app baixa o modelo (264 MB); depois funciona sem internet.

Fechar no X esconde o Gamediary na bandeja, perto do relógio, e ele continua percebendo os jogos da Steam. Para encerrar, use o botão direito no ícone e **Sair**. O início junto com o Windows liga e desliga em Configurações ou nesse mesmo menu.

Ao abrir, e a cada 6 horas, ele procura versão nova nas releases deste repositório e mostra um botão para atualizar.

## Jogo atual no overlay da live

O app grava o jogo em andamento em `%APPDATA%/br.gamediary.app/jogando.js`, no formato
`window.gamediary = {"jogo": "Hollow Knight", "quando": 1790000000000}`. Vale a sessão aberta ou, sem ela, o jogo aberto na Steam.
Um overlay local pode carregar esse arquivo como script. `quando` é renovado a cada 30 segundos: se parou, o app foi fechado.

| Atalho | O que faz |
| --- | --- |
| Ctrl Alt G | Anotar algo, de qualquer lugar do Windows, com o app aberto ou na bandeja |
| Ctrl Alt S | Tirar um print e gravar a voz por cima; de novo, guardar |
| Ctrl Alt C | Abrir o caderno por cima do jogo; de novo, fechar |
| Ctrl K | Buscar em tudo |
| Ctrl N | Nova página no diário do jogo atual |
| Ctrl Enter | Marcar o item da checklist |
| `[[` | Ligar a outro jogo |

Os três com Ctrl Alt podem ser trocados em Configurações.

## Onde está cada coisa

- `src-tauri/src/cofre.rs`: leitura e gravação das notas, com testes
- `src-tauri/src/steam_local.rs`: jogos instalados e jogo aberto agora, só leitura
- `src/lib/estado.svelte.ts`: regras da sessão e do jogo da vez
- `src-tauri/src/voz.rs` e `src-tauri/whisper/`: fala para texto
- `src-tauri/src/steam.rs` e `xbox.rs`: capas das lojas da Steam e do Xbox, e cor de destaque
- `src-tauri/src/programas.rs` e `src/lib/programas.ts`: jogos de fora da Steam, pelo nome do programa aberto
- `src-tauri/src/momento.rs`, `src/telas/Momento.svelte` e `src/lib/momento.ts`: o print com a voz, veja abaixo
- `src-tauri/src/caderno.rs` e `src/telas/Caderno.svelte`: o caderno por cima do jogo, veja abaixo
- `src-tauri/src/link.rs`: prévia dos links colados, guardada em `Previas` no diário
- `src/lib/editor.ts`: editor de Markdown ao vivo
- `src/lib/blocos.ts`: a nota como folha, em que foto, áudio e texto trocam de lugar
- `src/lib/riscos.ts` e `src/telas/Riscar.svelte`: caneta, círculo e seta por cima da foto. A riscada é um anexo novo, e a nota passa a apontar para ela
- `src/telas/`: as telas
- `src/lib/ingles.ts` e `src/lib/idioma.ts`: a interface em inglês

## O print com a voz

O atalho chama `momento::apertou`, que copia a tela do monitor em que o jogo está, ou do escolhido em Configurações, e mostra a janela `momento`: transparente, por cima de tudo, sem foco e sem receber cliques.
A página dela congela o quadro, faz a foto voar até a bolinha e grava. Apertar de novo guarda; 6 segundos sem fala guardam só o print, e 12 segundos de pausa encerram a gravação.
A janela principal decide o destino: a sessão em andamento, a folha do fim da sessão ou a página de hoje do jogo.
A fala só vira texto depois que o jogo fecha, para não disputar o processador com ele.

Em tela cheia exclusiva o Windows não deixa desenhar por cima, e o print pode sair preto. Em janela sem bordas funciona.

## O caderno por cima do jogo

A janela `caderno` é transparente e cobre o monitor do jogo. Aberta, recebe o mouse e o teclado; fechada, devolve o foco a quem estava na frente e some, ou fica só com a foto presa, deixando o clique passar.
A página lê o diário por conta própria. A sessão ela só lê, do `localStorage`: quem escreve é a janela principal, avisada por `caderno-mudou` e `caderno-riscou`.
No instante do print, `caderno::fora_do_print` tira a janela da captura.
Os riscos de cada foto ficam também em `gamediary.riscos`, só para se desenharem de novo; a foto riscada já está inteira em Anexos.

## Registrar outro jogo

O jogo da vez começa a contar sozinho. Ao abrir outro, a mesma janela pergunta se é para registrar, e o atalho do print responde sim; a pergunta também fica no app.
Com outra sessão em andamento, ela vai para `app.pausadas` e volta quando a nova for guardada. As regras estão em `estado.svelte.ts`.

## Idiomas

As frases ficam em português no código, dentro de `tx('...')`, e a tradução em `src/lib/ingles.ts`. Frase sem tradução não passa no `npm run check`.
Erro novo no Rust entra em `ERROS`, no mesmo arquivo; o teste de idioma cobra.
O app segue o idioma do Windows até a pessoa escolher no botão ao lado do logo.
Nomes de arquivo, pasta e valores do cabeçalho das notas (`status`, `como_foi`) ficam em português nos dois idiomas, para o mesmo diário servir em ambos.

## Testar

    cd src-tauri && cargo test
    npm run check
    node testes/blocos.mjs
    node testes/app.mjs <target>/debug/gamediary.exe
    node testes/folha.mjs <target>/debug/gamediary.exe
    node testes/riscar.mjs <target>/debug/gamediary.exe
    node testes/calendario.mjs <target>/debug/gamediary.exe
    node testes/links.mjs <target>/debug/gamediary.exe
    node testes/programas.mjs <target>/debug/gamediary.exe
    node testes/idioma.mjs <target>/debug/gamediary.exe
    node testes/voz.mjs <target>/debug/gamediary.exe
    node testes/momento.mjs <target>/debug/gamediary.exe
    node testes/caderno.mjs <target>/debug/gamediary.exe
    node testes/registrar.mjs <target>/debug/gamediary.exe
    node testes/conversao.mjs <target>/debug/gamediary.exe <pasta com o modelo de voz>

`momento`, `caderno` e `registrar` usam atalhos só deles, para não disputar com o Gamediary aberto. Rode os três um de cada vez: eles dividem a tela.
Os que recebem o executável usam o app de verdade num diário temporário e com uma Steam de mentira. Antes, gere com `npx tauri build --debug --no-bundle`.
A compilação fica fora do OneDrive, no caminho definido em `.cargo/config.toml` (o `<target>` acima).

## Refazer as imagens do README

    node testes/prints.mjs <target>/release/gamediary.exe

Abre o app num diário de demonstração e grava as telas em `docs/img`. Leva uns 30 segundos e precisa de internet, para as capas.
A janela vem para a frente no fim; evite digitar enquanto roda.

## Publicar uma versão

1. Suba o número em `package.json`, `src-tauri/Cargo.toml` e `src-tauri/tauri.conf.json`.
2. Gere o instalador com `TAURI_SIGNING_PRIVATE_KEY` com o caminho da chave de assinatura, que não fica no repositório.
3. Rode `node testes/latest.mjs <target>/release/bundle/nsis` para criar o `latest.json`.
4. Publique a release `vX.Y.Z` com o instalador, o `.sig` e o `latest.json`.
