// shortcut: latin subsets keep the shell CSS small, Japanese text falls back to system fonts; import 400.css for full JP slices if needed
import '@fontsource/zen-maru-gothic/latin-400.css'
import '@fontsource/zen-maru-gothic/latin-700.css'
import './app.css'
import { mount } from 'svelte'
import App from './App.svelte'

// Wait for the font before first paint so text never swaps from the fallback; a failed load still mounts.
await Promise.allSettled(['400', '700'].map((w) => document.fonts.load(`${w} 1em "Zen Maru Gothic"`)))

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
