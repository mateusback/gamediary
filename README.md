<div align="center">

<img src="src-tauri/icons/128x128@2x.png" width="96" alt="">

# Gamediary

**Finish the game you're playing.**<br>
One game at a time, with a diary that remembers where you left off.

[**Download for Windows**](https://github.com/mateusback/gamediary/releases/latest) · 7 MB · free · no account

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/img/home-light.webp">
  <img src="docs/img/home-dark.webp" alt="Home screen: Hollow Knight, 3 of 5 sessions done, the next step in large type and a Play button">
</picture>

</div>

You own a hundred games. You open Steam, scroll for a while, start something new, and drop it a week later because you forgot what you were doing.

Gamediary isn't another backlog to organize. You pick **one** game, commit to a few sessions, and every time you come back it shows the next thing to do and a Play button.

## How it works

### 1. Pick one of three

No endless library. Gamediary reads your installed Steam games and suggests three: one you're into, one you left behind, one you barely touched. Choose one for 3, 5 or 10 sessions. The rest can wait.

<img src="docs/img/pick.webp" alt="Three suggested games side by side: Hollow Knight, Celeste and Stardew Valley, each with time played and when it was last opened">

### 2. Play

The clock runs only while the Steam game is open. Remembered something, or a video you want to watch? Drop it here and go back to the game. Links wait until you're done.

<img src="docs/img/playing.webp" alt="During a session: the current goal, a 42 minute timer with a progress bar, and a field to jot down ideas">

### 3. Leave yourself a trail

Close the game and Gamediary comes back with a few short questions. The last one matters most: **where do you start next time?** Your answer is the first thing you'll see when you return.

<img src="docs/img/wrap-up.webp" alt="End of session: did you reach the goal, what happened, how it felt, and where to start next time">

And if you get the itch to switch games midway, it asks why first. You can always switch. You just do it on purpose.

## A diary worth rereading

Text, screenshots, voice notes and checklists on the same page, in whatever order you like. Paste a link and it becomes a preview card. Record a voice note and it can be turned into text right on your PC.

<img src="docs/img/page.webp" alt="A diary page with a title, a mood, a line of text, a screenshot, an audio recording and a checklist">

The calendar fills up with the covers of what you played and how each day felt.

<img src="docs/img/calendar.webp" alt="December calendar with game covers on the days played, and the list of sessions beside it">

Each game keeps its whole story: sessions, to-dos, builds and secrets.

<img src="docs/img/game.webp" alt="Game page for Hollow Knight with its diary entries, to-do list and notes">

## Also in the box

- **Beyond Steam.** Notices VALORANT, League of Legends, Fortnite, Roblox and others opening and closing. For a game it doesn't know, point it to the program.
- **Console games too.** Log a session after you've played it on the couch.
- **Asks before tracking other games.** Open something that isn't your current game and a bubble asks whether to track it. Your running session pauses and comes back later.
- **Screenshot with your voice.** <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>S</kbd> freezes the screen, and the shot flies into a microphone bubble over your game. Talk, press again, and both land in the diary. Say nothing and it keeps just the shot. You can change the shortcut and pick which monitor to capture in Settings.
- **Draw on your screenshots.** Circle a spot on the map, add an arrow or scribble with the pen, from the diary or mid-game. The original file is kept.
- **A notebook over your game.** <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>C</kbd> slides in your goal, to-dos and screenshots without leaving the game. Keep a map pinned in the corner while you play. Works in borderless windowed mode, not exclusive fullscreen.
- **Capture from anywhere.** <kbd>Ctrl</kbd> <kbd>Alt</kbd> <kbd>G</kbd> takes a note without leaving what you're doing.
- **Search everything** with <kbd>Ctrl</kbd> <kbd>K</kbd>.
- **For streamers.** The current game is written to a local file your overlay can read.
- **Light and dark**, following Windows.
- **English and Brazilian Portuguese**, voice transcription included. It follows Windows, and the button next to the logo switches.
- **Updates itself** with one click.

## Your notes are yours

Everything is saved as plain Markdown in a folder you choose. Open it in Obsidian, back it up, or walk away with it.

```
Gamediary/
├─ Foco.md                 the current game and your history of switches
├─ Anexos/                 photos, audio and covers
└─ Jogos/
   └─ Hollow Knight/
      ├─ Jogo.md           game details and notes
      ├─ Para fazer.md     to-dos
      └─ Diário/           one file per session
```

File and folder names stay in Portuguese in both languages, so the same diary works in either one.

There's no account, no telemetry and no Gamediary server. The app goes online only to fetch covers from the Steam and Xbox stores, preview links you paste, check GitHub for updates, and download the transcription model once (264 MB) if you ask for it. After that, audio is transcribed offline and never leaves your PC.

## Install

1. Download the `.exe` from the [latest release](https://github.com/mateusback/gamediary/releases/latest) and run it. It needs 64-bit Windows.
2. The installer isn't code-signed yet, so Windows may show a warning. Choose **More info**, then **Run anyway**.
3. Pick your game.

Closing the window keeps Gamediary in the tray so it can notice your games. It also starts with Windows by default; you can turn that off in Settings or from the tray icon.

## Build from source

Made with Rust ([Tauri 2](https://tauri.app)) and Svelte 5. You'll need Node.js and the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run app
```

Architecture, tests and the release process are in [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md) (in Portuguese).

## License

The code is [MIT licensed](LICENSE).

---

<sub>Game names, covers and screenshots belong to their respective owners and appear here only to show the app in use. Gamediary is not affiliated with Valve, Microsoft or any game studio.</sub>
