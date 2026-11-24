import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import './index.css'
import App from './App.tsx'
import { SeitenFehlerGrenze } from './components/SeitenFehlerGrenze'
import { preloadFehlerBehandeln } from './components/seitenLaden'

// Chunk nach neuem Deploy nicht mehr vorhanden → einmalig neu laden (Schleifenschutz in seitenLaden.ts)
window.addEventListener('vite:preloadError', preloadFehlerBehandeln)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SeitenFehlerGrenze vollbild>
      <App />
    </SeitenFehlerGrenze>
  </StrictMode>,
)
