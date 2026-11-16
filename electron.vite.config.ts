import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = resolve(__dirname, 'src/shared')
const assets = resolve(__dirname, 'assets')

export default defineConfig({
  main: {
    resolve: { alias: { '@shared': shared, '@assets': assets } }
  },
  preload: {
    resolve: { alias: { '@shared': shared, '@assets': assets } }
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve(__dirname, 'src/renderer/src'),
        '@shared': shared,
        '@assets': assets
      }
    },
    plugins: [react()],
    worker: { format: 'es' }
  }
})
