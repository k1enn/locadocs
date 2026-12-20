// shortcut: latin subsets keep the shell CSS small, Japanese text falls back to system fonts; import 400.css for full JP slices if needed
import '@fontsource/zen-maru-gothic/latin-400.css'
import '@fontsource/zen-maru-gothic/latin-700.css'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'

// index.html already painted a static copy of the shell; swap it for the live app, keeping any files picked meanwhile.
const root = document.getElementById('app')!
const early = [...(root.querySelector<HTMLInputElement>('input[type=file]')?.files ?? [])]
root.replaceChildren()
const app = mount(App, { target: root, props: { early } })

console.log('%c🍓 psst… nhi()', 'color:#d7263d;font:700 16px sans-serif')
Object.assign(globalThis, { nhi: () => import('./diag').then((m) => m.hint()) })

if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js', { scope: '/' }))

export default app
