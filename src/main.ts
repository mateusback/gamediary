import '@fontsource-variable/instrument-sans'
import './app.css'
import { mount } from 'svelte'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { LOCAL } from './lib/idioma'

document.documentElement.lang = LOCAL
const target = document.getElementById('app')!
const janela = getCurrentWindow().label
// As janelas por cima do jogo são outras páginas, sem carregar o app inteiro.
if (janela !== 'main') document.documentElement.dataset.janela = janela
if (janela === 'caderno') void import('./telas/Caderno.svelte').then((m) => mount(m.default, { target }))
else if (janela === 'momento') {
  void import('./telas/Momento.svelte').then((m) => mount(m.default, { target }))
} else void import('./App.svelte').then((m) => mount(m.default, { target }))
