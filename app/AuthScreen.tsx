import { useState } from 'react'
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'

const C = { dark: '#264653', accent: '#E76F51', bg: '#F5F5F5', danger: '#D9534F' }

type Props = {
  apiUrl: string
  onLoggedIn: (token: string, email: string) => void
}

export default function AuthScreen({ apiUrl, onLoggedIn }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`${apiUrl}/${mode === 'login' ? 'login' : 'register'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => null) as { token?: string; user?: { email: string }; error?: string } | null
      if (!res.ok || !data?.token || !data.user) {
        setError(typeof data?.error === 'string' ? data.error : 'Não foi possível entrar')
        return
      }
      onLoggedIn(data.token, data.user.email)
    } catch {
      setError('Sem conexão com o servidor')
    } finally {
      setBusy(false)
    }
  }

  const creating = mode === 'register'

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={styles.title}>Meu calendário</Text>
      <Text style={styles.subtitle}>{creating ? 'Crie sua conta para guardar os eventos.' : 'Entre para ver seus eventos.'}</Text>

      <TextInput
        placeholder="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        style={styles.input}
      />
      <TextInput
        placeholder="Senha"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.input}
      />

      {error && <Text style={styles.error}>{error}</Text>}

      <TouchableOpacity style={styles.button} onPress={submit} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{creating ? 'Criar conta' : 'Entrar'}</Text>}
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => { setMode(creating ? 'login' : 'register'); setError(null) }}
        style={styles.switch}
      >
        <Text style={styles.switchText}>
          {creating ? 'Já tenho conta' : 'Criar uma conta'}
        </Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, backgroundColor: C.bg },
  title: { fontSize: 28, fontWeight: 'bold', color: C.dark, marginBottom: 8 },
  subtitle: { color: '#666', marginBottom: 24 },
  input: { borderWidth: 1, borderColor: '#ddd', backgroundColor: '#fff', borderRadius: 10, padding: 12, marginBottom: 12 },
  error: { color: C.danger, marginBottom: 12 },
  button: { backgroundColor: C.dark, padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  switch: { padding: 16, alignItems: 'center' },
  switchText: { color: C.accent, fontWeight: '600' },
})
