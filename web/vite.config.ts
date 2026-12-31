import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const api = { '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:8010', changeOrigin: false } }

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Site View', short_name: 'Site View', description: 'See every detail. Control every project.',
        theme_color: '#F5F2EF', background_color: '#F5F2EF', display: 'standalone', start_url: '/', lang: 'en-IN', categories: ['business', 'productivity'],
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Daily report', url: '/today?do=report' }, { name: 'Attendance', url: '/today?do=attendance' }, { name: 'Add photos', url: '/today?do=photos' },
        ],
      },
      // Our own worker file (src/sw.ts). The generated one breaks when the project folder has an apostrophe in its path.
      strategies: 'injectManifest', srcDir: 'src', filename: 'sw.ts',
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
    }),
  ],
  server: { port: 5180, strictPort: true, proxy: api },
  preview: { port: 4173, proxy: api },
})
