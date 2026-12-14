import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Modal, Platform,
  RefreshControl, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native'
import { Calendar, DateData } from 'react-native-calendars'
import AuthScreen from './AuthScreen'
import { clearToken, getToken, saveToken } from './session'

const API_URL = process.env.EXPO_PUBLIC_API_URL!
console.log('API_URL:', API_URL);

const C = { dark: '#264653', accent: '#E76F51', bg: '#F5F5F5', danger: '#D9534F' }

type Event = {
  id: string
  title: string
  location: string | null
  description: string | null
  start_at: string
}

const pad = (n: number) => String(n).padStart(2, '0')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function monthRange(year: number, month: number) {
  const next = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 }
  return { from: `${year}-${pad(month)}-01`, to: `${next.y}-${pad(next.m)}-01` }
}

function isValid(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return false
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = time.split(':').map(Number)
  const dt = new Date(y, m - 1, d)
  return dt.getMonth() === m - 1 && dt.getDate() === d && hh < 24 && mm < 60
}

export default function App() {
  const now = new Date()
  const [month, setMonth] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 })
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)

  const [token, setToken] = useState<string | null>(null)
  const [accountEmail, setAccountEmail] = useState<string | null>(null)
  const [booting, setBooting] = useState(true)

  const [modalVisible, setModalVisible] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [saving, setSaving] = useState(false)

  const signOut = useCallback(async (current: string | null) => {
    if (current) {
      await fetch(`${API_URL}/logout`, { method: 'POST', headers: { Authorization: `Bearer ${current}` } }).catch(() => {})
    }
    await clearToken()
    setToken(null)
    setAccountEmail(null)
    setEvents([])
    setError(null)
  }, [])

  const loadEvents = useCallback(async () => {
    if (!token) return
    try {
      const { from, to } = monthRange(month.year, month.month)
      const res = await fetch(`${API_URL}/events?from=${from}&to=${to}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      console.log('Status da API:', res.status);
      if (res.status === 401) {
        await signOut(token)
        return
      }
      if (!res.ok) throw new Error('Falha ao carregar')
      setEvents(await res.json())
      setError(null)
    } catch {
      setError('Não foi possível carregar os eventos')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [month, token, signOut])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const saved = await getToken()
      if (cancelled) return
      if (!saved) {
        setBooting(false)
        return
      }
      try {
        const res = await fetch(`${API_URL}/me`, { headers: { Authorization: `Bearer ${saved}` } })
        if (res.status === 401) {
          await clearToken()
          setBooting(false)
          return
        }
        if (res.ok) {
          const me = (await res.json()) as { email: string }
          setAccountEmail(me.email)
        }
      } catch {
        // Sem rede: mantém o token e deixa a lista mostrar o erro.
      }
      if (cancelled) return
      setLoading(true)
      setToken(saved)
      setBooting(false)
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    loadEvents()
  }, [loadEvents])

  async function onLoggedIn(nextToken: string, email: string) {
    await saveToken(nextToken)
    setAccountEmail(email)
    setLoading(true)
    setToken(nextToken)
  }

  const markedDates = useMemo(() => {
    const marks: Record<string, any> = {}
    events.forEach((e) => {
      marks[e.start_at.slice(0, 10)] = { marked: true, dotColor: C.accent }
    })
    if (selectedDay) {
      marks[selectedDay] = { ...marks[selectedDay], selected: true, selectedColor: C.dark }
    }
    return marks
  }, [events, selectedDay])

  const visible = selectedDay ? events.filter((e) => e.start_at.startsWith(selectedDay)) : events

  function openNew() {
    setEditingId(null)
    setTitle(''); setLocation(''); setDescription(''); setTime('')
    setDate(selectedDay ?? today())
    setModalVisible(true)
  }

  function openEdit(e: Event) {
    setEditingId(e.id)
    setTitle(e.title)
    setLocation(e.location ?? '')
    setDescription(e.description ?? '')
    setDate(e.start_at.slice(0, 10))
    setTime(e.start_at.slice(11, 16))
    setModalVisible(true)
  }

  async function save() {
    if (!title.trim()) return Alert.alert('Atenção', 'Informe o título.')
    if (!isValid(date, time)) return Alert.alert('Data ou hora inválida', 'Use AAAA-MM-DD e HH:MM.')

    setSaving(true)
    try {
      if (!token) return
      const res = await fetch(`${API_URL}/events${editingId ? `/${editingId}` : ''}`, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          title: title.trim(),
          location: location.trim() || undefined,
          description: description.trim() || undefined,
          start_at: `${date}T${time}:00`,
        }),
      })
      if (res.status === 401) {
        setModalVisible(false)
        await signOut(token)
        return
      }
      if (!res.ok) throw new Error()
      setModalVisible(false)
      await loadEvents()
    } catch {
      Alert.alert('Erro', 'Não foi possível salvar o evento.')
    } finally {
      setSaving(false)
    }
  }

  function remove(e: Event) {
    Alert.alert('Excluir evento', `Excluir "${e.title}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: async () => {
          try {
            if (!token) return
            const res = await fetch(`${API_URL}/events/${e.id}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            })
            if (res.status === 401) {
              await signOut(token)
              return
            }
            if (!res.ok) throw new Error()
            await loadEvents()
          } catch {
            Alert.alert('Erro', 'Não foi possível excluir.')
          }
        },
      },
    ])
  }

  if (booting) return <ActivityIndicator style={{ marginTop: 120 }} color={C.dark} />
  if (!token) return <AuthScreen apiUrl={API_URL} onLoggedIn={onLoggedIn} />
  if (loading) return <ActivityIndicator style={{ marginTop: 120 }} color={C.dark} />

  const header = (
    <View>
      <View style={styles.titleRow}>
        <View>
          <Text style={styles.header}>Meu calendário</Text>
          {accountEmail && <Text style={styles.account}>{accountEmail}</Text>}
        </View>
        <TouchableOpacity onPress={() => signOut(token)}>
          <Text style={styles.link}>Sair</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.calendarWrap}>
        <Calendar
          markedDates={markedDates}
          onMonthChange={(m: DateData) => setMonth({ year: m.year, month: m.month })}
          onDayPress={(d: DateData) => setSelectedDay(d.dateString === selectedDay ? null : d.dateString)}
          theme={{
            todayTextColor: C.accent,
            arrowColor: C.dark,
            monthTextColor: C.dark,
            textMonthFontWeight: 'bold',
          }}
        />
      </View>

      {error && (
        <TouchableOpacity style={styles.errorBox} onPress={loadEvents}>
          <Text style={styles.errorText}>{error}. Toque para tentar de novo.</Text>
        </TouchableOpacity>
      )}

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>
          {selectedDay ? `Dia ${selectedDay.split('-').reverse().join('/')}` : 'Eventos do mês'}
          {` · ${visible.length}`}
        </Text>
        {selectedDay && (
          <TouchableOpacity onPress={() => setSelectedDay(null)}>
            <Text style={styles.link}>Ver o mês todo</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  )

  return (
    <View style={styles.container}>
      <FlatList
        data={visible}
        keyExtractor={(e) => e.id}
        ListHeaderComponent={header}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadEvents() }} />
        }
        ListEmptyComponent={<Text style={styles.empty}>Nenhum evento. Toque no + para criar.</Text>}
        renderItem={({ item }) => {
          const start = new Date(item.start_at)
          const past = start < new Date()
          return (
            <TouchableOpacity activeOpacity={0.8} onPress={() => openEdit(item)} onLongPress={() => remove(item)}
              style={[styles.card, past && { opacity: 0.55 }]}>
              <View style={styles.dateBox}>
                <Text style={styles.dateDay}>{pad(start.getDate())}</Text>
                <Text style={styles.dateTime}>{pad(start.getHours())}:{pad(start.getMinutes())}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardSub}>📍 {item.location || 'Local não informado'}</Text>
                {!!item.description && <Text style={styles.cardDesc} numberOfLines={2}>{item.description}</Text>}
              </View>
              <TouchableOpacity onPress={() => remove(item)} hitSlop={10}>
                <Text style={styles.delete}>🗑</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          )
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={openNew}>
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.sheet}>
            <Text style={styles.modalTitle}>{editingId ? 'Editar evento' : 'Novo evento'}</Text>
            <TextInput placeholder="Título" value={title} onChangeText={setTitle} style={styles.input} />
            <TextInput placeholder="Local" value={location} onChangeText={setLocation} style={styles.input} />
            <TextInput placeholder="Descrição" value={description} onChangeText={setDescription}
              style={[styles.input, { height: 70 }]} multiline />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TextInput placeholder="AAAA-MM-DD" value={date} onChangeText={setDate} style={[styles.input, { flex: 1.4 }]} />
              <TextInput placeholder="HH:MM" value={time} onChangeText={setTime} style={[styles.input, { flex: 1 }]}
                keyboardType="numbers-and-punctuation" />
            </View>
            <TouchableOpacity style={styles.save} onPress={save} disabled={saving}>
              <Text style={styles.saveText}>{saving ? 'Salvando...' : 'Salvar'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ padding: 14, alignItems: 'center' }} onPress={() => setModalVisible(false)}>
              <Text style={{ color: '#666' }}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const shadow = { shadowColor: '#000', shadowOpacity: 0.07, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 }

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 60, paddingHorizontal: 16, backgroundColor: C.bg },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 },
  header: { fontSize: 28, fontWeight: 'bold', color: C.dark },
  account: { color: '#666', marginTop: 2 },
  calendarWrap: { borderRadius: 16, overflow: 'hidden', backgroundColor: '#fff', ...shadow },
  errorBox: { backgroundColor: '#FDECEA', padding: 12, borderRadius: 10, marginTop: 14 },
  errorText: { color: C.danger },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 22, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '600', color: C.dark },
  link: { color: C.accent, fontWeight: '600' },
  empty: { textAlign: 'center', color: '#888', marginTop: 24 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', padding: 12, borderRadius: 14, marginBottom: 10, ...shadow },
  dateBox: { backgroundColor: C.dark, borderRadius: 10, paddingVertical: 8, width: 58, alignItems: 'center' },
  dateDay: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  dateTime: { color: '#cfe3e8', fontSize: 12 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#222', marginBottom: 3 },
  cardSub: { fontSize: 13, color: '#666' },
  cardDesc: { fontSize: 12, color: '#888', marginTop: 3 },
  delete: { fontSize: 18 },
  fab: { position: 'absolute', right: 20, bottom: 32, width: 58, height: 58, borderRadius: 29, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', ...shadow },
  fabText: { color: '#fff', fontSize: 32, marginTop: -2 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { backgroundColor: '#fff', padding: 20, paddingBottom: 30, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  modalTitle: { fontSize: 22, fontWeight: 'bold', color: C.dark, marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 12, marginBottom: 12 },
  save: { backgroundColor: C.dark, padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  saveText: { color: '#fff', fontWeight: 'bold' },
})