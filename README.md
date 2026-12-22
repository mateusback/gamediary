# Gamediary

Um jogo por vez, com um diário para lembrar onde você parou. Para Windows. O núcleo é em Rust (Tauri 2) e a interface em Svelte.
As notas são arquivos Markdown comuns, então a mesma pasta abre no Obsidian.

## Usar

    npm install
    npm run app          # abre em modo de desenvolvimento
    npm run instalador   # gera o instalador em C:/Users/mateu/.cargo-target/gamediary/release/bundle/nsis

O diário fica em `Documentos/Gamediary`. Dá para trocar a pasta no rodapé da barra lateral.

## Como funciona

1. **Escolher.** O app lê os jogos instalados pela Steam e mostra três, com o motivo de cada um.
2. **Combinar.** O escolhido vira o jogo da vez por 3, 5 ou 10 sessões, com um primeiro passo.
3. **Jogar.** O tempo conta enquanto o jogo está aberto na Steam. Links e ideias ficam guardados.
4. **Fechar.** Ao sair do jogo o app volta com três perguntas; a última é por onde começar da próxima vez.
5. **Decidir de novo.** Cumprido o combinado: continuar, marcar como zerado ou escolher outro.

Áudios viram texto no próprio PC, com o Whisper. No primeiro uso o app baixa o modelo (264 MB); depois funciona sem internet.

O Gamediary precisa estar aberto, pode ser minimizado, para perceber os jogos da Steam.

| Atalho | O que faz |
| --- | --- |
| Ctrl Alt G | Anotar algo, de qualquer lugar do Windows, com o app aberto ou minimizado |
| Ctrl K | Buscar em tudo |
| Ctrl N | Nova página no diário do jogo atual |
| Ctrl Enter | Marcar o item da checklist |
| `[[` | Ligar a outro jogo |

## Onde está cada coisa

- `src-tauri/src/cofre.rs`: leitura e gravação das notas, com testes
- `src-tauri/src/steam_local.rs`: jogos instalados e jogo aberto agora, só leitura
- `src/lib/estado.svelte.ts`: regras da sessão e do jogo da vez
- `src-tauri/src/voz.rs` e `src-tauri/whisper/`: fala para texto
- `src-tauri/src/steam.rs`: capas da Steam e cor de destaque
- `src/lib/editor.ts`: editor de Markdown ao vivo
- `src/telas/`: as telas

## Testar

    cd src-tauri && cargo test
    npm run check
    node testes/app.mjs C:/Users/mateu/.cargo-target/gamediary/debug/gamediary.exe
    node testes/voz.mjs C:/Users/mateu/.cargo-target/gamediary/debug/gamediary.exe

O último usa o app de verdade num diário temporário e com uma Steam de mentira. Antes, gere com `npx tauri build --debug --no-bundle`.
A compilação fica fora do OneDrive, no caminho definido em `.cargo/config.toml`.
