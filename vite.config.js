import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [],
      manifest: {
        name: 'AIRTECH GSE',
        short_name: 'AIRTECH',
        description: 'Aircraft GSE monitoring and control',
        theme_color: '#10243b',
        background_color: '#f3f6fa',
        display: 'standalone',
        start_url: '/',
        icons: []
      }
    })
  ]
})
