import { useState } from 'react'
import { Button, TextInput } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { AuthRahmen, Meldung } from './AuthRahmen'
import { useAuth } from './kontext'
import { authFehlerText, PASSWORT_HINWEIS, passwortPruefen } from './logik'

/**
 * Nach Klick auf den Link „Passwort zurücksetzen“ (Event PASSWORD_RECOVERY) oder beim
 * ersten Login mit einem vom Administrator vergebenen Startpasswort (erstesPasswort).
 */
export function PasswortNeuSeite({ erstesPasswort }: { erstesPasswort?: boolean } = {}) {
  const { passwortRecoveryBeenden, session } = useAuth()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [fehler, setFehler] = useState<string>()
  const [laeuft, setLaeuft] = useState(false)
  const [fertig, setFertig] = useState(false)

  const senden = async () => {
    if (!supabase) return
    const pruef = passwortPruefen(pw, pw2, session?.user?.email)
    if (pruef) return setFehler(pruef)
    setLaeuft(true)
    setFehler(undefined)
    const { error } = await supabase.auth.updateUser({ password: pw, data: { passwort_aendern: false } })
    setLaeuft(false)
    if (error) setFehler(authFehlerText(error))
    else setFertig(true)
  }

  return (
    <AuthRahmen
      titel={erstesPasswort ? 'Eigenes Passwort festlegen' : 'Neues Passwort'}
      untertitel={
        erstesPasswort
          ? 'Du hast dich mit einem Startpasswort angemeldet. Bitte lege jetzt dein eigenes Passwort fest.'
          : 'Bitte ein neues Passwort für dein Konto vergeben.'
      }
    >
      {fertig ? (
        <>
          <Meldung art="ok">Das Passwort wurde geändert.</Meldung>
          <Button size="lg" onClick={passwortRecoveryBeenden}>
            Weiter zur App
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void senden()
          }}
        >
          <TextInput
            label="Neues Passwort"
            type="password"
            autoComplete="new-password"
            hint={PASSWORT_HINWEIS}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
            autoFocus
          />
          <TextInput label="Passwort wiederholen" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
          {fehler && <Meldung art="fehler">{fehler}</Meldung>}
          <Button type="submit" size="lg" disabled={!pw || !pw2 || laeuft}>
            {laeuft ? 'Wird gespeichert …' : 'Passwort speichern'}
          </Button>
        </form>
      )}
    </AuthRahmen>
  )
}
