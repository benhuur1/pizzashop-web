import path from 'node:path'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Dentro do Docker o watch por eventos não enxerga mudanças no bind mount,
    // então o container liga o polling via VITE_USE_POLLING=true.
    watch:
      process.env.VITE_USE_POLLING === 'true'
        ? { usePolling: true }
        : undefined,
  },
})
