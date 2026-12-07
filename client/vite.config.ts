import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { offlineShell } from './offlineShell.ts'
import tailwindcss from '@tailwindcss/vite'

const apiTarget = 'http://127.0.0.1:4000'
const apiProxy = {
  '/api': { target: apiTarget, ws: true },
  '/ready': apiTarget,
  '/private-assets': apiTarget,
}

export default defineConfig({
  root: path.resolve(__dirname),
  plugins: [tailwindcss(), react(), offlineShell()],
  css: { postcss: { plugins: [] } },
  server: {
    watch: {
      ignored: ['**/node_modules/**', '**/.git/**'],
    },
    proxy: {
    
      ...apiProxy,
    },
  },
  preview: { proxy: apiProxy },
})
