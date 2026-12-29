/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Content-Security-Policy als <meta> (GitHub Pages erlaubt keine eigenen HTTP-Header). Nur im Build:
 * der Dev-Server braucht Inline-Skripte (React-Refresh) und WebSockets. Die Supabase-URL kommt aus der Env,
 * damit der lokale Modus ohne Supabase mit strikterem connect-src auskommt.
 */
function cspPlugin(supabaseUrl: string | undefined): Plugin {
  const quellen = ["'self'"]
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl)
      quellen.push(u.origin, `wss://${u.host}`)
    }
  } catch {
    /* ungültige URL: nur 'self' */
  }
  // Wetter der Lageansicht (features/einsatzleitung/wetter.ts)
  quellen.push('https://api.open-meteo.com')
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://tile.openstreetmap.org",
    "font-src 'self' data:",
    `connect-src ${quellen.join(' ')}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ')
  return {
    name: 'bos-csp',
    enforce: 'pre',
    transformIndexHtml(html, ctx) {
      // Dev-Server: ohne CSP (React-Refresh nutzt Inline-Skripte und WebSockets)
      const meta = ctx.server
        ? ''
        : `<meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer" content="strict-origin-when-cross-origin" />`
      return html.replace('<!--BOS_CSP-->', meta)
    },
  }
}

// Für GitHub Pages wird BASE_PATH=/<repo>/ gesetzt (siehe .github/workflows/deploy.yml)
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env }
  return {
    base: process.env.BASE_PATH || '/',
    build: { sourcemap: false },
    plugins: [
      cspPlugin(env.VITE_SUPABASE_URL),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg'],
        manifest: {
          name: 'BOS Drohnen – Einsatzdokumentation',
          short_name: 'BOS Drohnen',
          description: 'Flugtagebuch, Checklisten, Piloten- und Geräteverwaltung für BOS-Drohneneinsätze',
          lang: 'de-AT',
          theme_color: '#a81010',
          background_color: '#ffffff',
          display: 'standalone',
          start_url: '.',
          scope: '.',
          icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          // Web Push (public/sw-push.js, same-origin). Relativ zum Service Worker, gilt also für jeden Basis-Pfad.
          importScripts: ['sw-push.js'],
        },
      }),
    ],
    test: {
      environment: 'jsdom',
      setupFiles: ['src/test-setup.ts'],
    },
  }
})
