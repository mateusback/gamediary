import '@fontsource-variable/instrument-sans'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'
import { LOCAL } from './lib/idioma'

document.documentElement.lang = LOCAL
mount(App, { target: document.getElementById('app')! })
