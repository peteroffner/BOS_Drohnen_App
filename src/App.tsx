import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { lazySeite } from './components/seitenLaden'
import { UpdateHinweis } from './components/UpdateHinweis'
import { RequireOrg } from './features/einstellungen/RequireOrg'
import { AuthProvider } from './features/auth/AuthProvider'
import { RequireAuth } from './features/auth/RequireAuth'
import { CLOUD } from './lib/supabase'
const EinstellungenPage = lazySeite(() => import('./features/einstellungen/EinstellungenPage'), 'EinstellungenPage')
// Modul A – Einsatz, Flugbuch, Notfall
const StartPage = lazySeite(() => import('./features/einsatz/StartPage'), 'StartPage')
const EinsatzListePage = lazySeite(() => import('./features/einsatz/EinsatzListePage'), 'EinsatzListePage')
const EinsatzNeuPage = lazySeite(() => import('./features/einsatz/EinsatzNeuPage'), 'EinsatzNeuPage')
const EinsatzDetailPage = lazySeite(() => import('./features/einsatz/EinsatzDetailPage'), 'EinsatzDetailPage')
const FlugbuchPage = lazySeite(() => import('./features/flugbuch/FlugbuchPage'), 'FlugbuchPage')
const NotfallPage = lazySeite(() => import('./features/notfall/NotfallPage'), 'NotfallPage')
// Modul B – Piloten, Geräte, Wartung
const PilotenListePage = lazySeite(() => import('./features/piloten/PilotenListePage'), 'PilotenListePage')
const PilotDetailPage = lazySeite(() => import('./features/piloten/PilotDetailPage'), 'PilotDetailPage')
const GeraeteListePage = lazySeite(() => import('./features/geraete/GeraeteListePage'), 'GeraeteListePage')
const GeraetDetailPage = lazySeite(() => import('./features/geraete/GeraetDetailPage'), 'GeraetDetailPage')
const KalenderPage = lazySeite(() => import('./features/reservierungen/KalenderPage'), 'KalenderPage')
// Modul C – Karte, Auswertung, Export
const KartePage = lazySeite(() => import('./features/karte/KartePage'), 'KartePage')
// Modul F – Benutzerverwaltung (nur Cloud-Modus)
const BenutzerPage = lazySeite(() => import('./features/benutzer/BenutzerPage'), 'BenutzerPage')
const AuswertungPage = lazySeite(() => import('./features/auswertung/AuswertungPage'), 'AuswertungPage')

/** Lokal: Organisation einrichten wie in Phase 1. Cloud: Login + Mitgliedschaft. */
const Zugang = CLOUD ? RequireAuth : RequireOrg

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <UpdateHinweis />
      <AuthProvider>
        <Zugang>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<StartPage />} />
              <Route path="einsaetze" element={<EinsatzListePage />} />
              <Route path="einsaetze/neu" element={<EinsatzNeuPage />} />
              <Route path="einsaetze/:id" element={<EinsatzDetailPage />} />
              <Route path="flugbuch" element={<FlugbuchPage />} />
              <Route path="notfall" element={<NotfallPage />} />
              <Route path="piloten" element={<PilotenListePage />} />
              <Route path="piloten/:id" element={<PilotDetailPage />} />
              <Route path="geraete" element={<GeraeteListePage />} />
              <Route path="geraete/:id" element={<GeraetDetailPage />} />
              <Route path="kalender" element={<KalenderPage />} />
              <Route path="reservierungen" element={<Navigate to="/kalender" replace />} />
              <Route path="karte" element={<KartePage />} />
              <Route path="auswertung" element={<AuswertungPage />} />
              <Route path="einstellungen" element={<EinstellungenPage />} />
              {CLOUD && <Route path="benutzer" element={<BenutzerPage />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Zugang>
      </AuthProvider>
    </BrowserRouter>
  )
}
