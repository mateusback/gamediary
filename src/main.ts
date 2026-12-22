import '@fontsource-variable/instrument-sans'
import './app.css'
import { mount } from 'svelte'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { LOCAL } from './lib/idioma'

document.documentElement.lang = LOCAL
const target = document.getElementById('app')!
// A janela do print é outra página, sem carregar o app inteiro.
if (getCurrentWindow().label === 'momento') {
  document.documentElement.dataset.janela = 'momento'
  void import('./telas/Momento.svelte').then((m) => mount(m.default, { target }))
} else void import('./App.svelte').then((m) => mount(m.default, { target }))
