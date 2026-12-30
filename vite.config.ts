import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, cpSync } from 'node:fs'
export default defineConfig({
  base: '/pdf-insight/',
  plugins: [
    react(),
    {
      name: 'pages-fallback',
      apply: 'build',
      closeBundle() {
        copyFileSync('dist/index.html', 'dist/404.html')
        cpSync('node_modules/pdfjs-dist/wasm', 'dist/wasm', { recursive: true })
      },
    },
  ],
})
