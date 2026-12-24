import { execSync } from 'node:child_process'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

function getCommitSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse HEAD').toString().trim().slice(0, 7)
  } catch {
    return 'dev'
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(getCommitSha()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // The landing page's 3D is big and signed-in users never see it, so don't cache it up front.
        globIgnores: ['**/CourseScene-*.js', '**/*.city-*.js', '**/*.ground-*.png'],
      },
      includeAssets: ['favicon.png', 'favicon-64.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'ARS Dream',
        short_name: 'ARS Dream',
        description: 'Find and register for marathons.',
        theme_color: '#fbfcff',
        background_color: '#fbfcff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pwa-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // Visual Studio's solution index files under .vs/ get locked while VS has the
    // AppHost solution open, which crashes Vite's file watcher with EBUSY.
    watch: {
      ignored: ['**/.vs/**'],
    },
  },
})
