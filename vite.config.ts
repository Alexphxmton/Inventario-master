import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const srcDir = decodeURIComponent(
  new URL('./src', (import.meta as unknown as { url: string }).url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
)

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': srcDir,
    },
  },
})
