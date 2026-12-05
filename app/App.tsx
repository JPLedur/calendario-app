import { useEffect, useMemo, useState } from "react";
import { Calendar, DateData } from "react-native-calendars";
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  Text,
  View,
} from "react-native";

const API_URL = "https://api.ledur-apps.workers.dev";

type Event = {
  id: string;
  title: string;
  location: string | null;
  start_at: string;
};

type Marks = Record<
  string,
  { marked?: boolean; dotColor?: string; selected?: boolean; selectedColor?: string }
>;

export default function App() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const markedDates = useMemo(() => {
    const marks: Marks = {};
    events.forEach((e) => {
      marks[e.start_at.slice(0, 10)] = { marked: true, dotColor: "#E76F51" };
    });
    if (selectedDay) {
      marks[selectedDay] = {
        ...marks[selectedDay],
        selected: true,
        selectedColor: "#264653",
      };
    }
    return marks;
  }, [events, selectedDay]);

  const visibleEvents = selectedDay
    ? events.filter((e) => e.start_at.startsWith(selectedDay))
    : events;

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`${API_URL}/events?from=2026-12-01&to=2027-01-01`);
        if (!res.ok) throw new Error("Falha ao carregar");
        setEvents(await res.json());
      } catch {
        setError("Não foi possível carregar os eventos");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) return <ActivityIndicator style={{ marginTop: 80 }} />;
  if (error) return <Text style={styles.msg}>{error}</Text>;

  return (
    <View style={styles.container}>
      <Text style={styles.header}>Meu calendário</Text>

      <View style={styles.calendarWrap}>
        <Calendar
          markedDates={markedDates}
          onDayPress={(day: DateData) =>
            setSelectedDay(day.dateString === selectedDay ? null : day.dateString)
          }
          theme={{
            todayTextColor: "#E76F51",
            arrowColor: "#264653",
            monthTextColor: "#264653",
            textMonthFontWeight: "bold",
          }}
        />
      </View>

      <Text style={styles.sectionTitle}>
        {selectedDay
          ? `Eventos de ${selectedDay.split("-").reverse().join("/")}`
          : "Todos os eventos"}
      </Text>

      <FlatList
        data={visibleEvents}
        keyExtractor={(e) => e.id}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={styles.empty}>Nenhum evento neste dia</Text>}
        renderItem={({ item }) => (
          <View style={styles.eventCard}>
            <View style={styles.accent} />
            <View style={styles.cardBody}>
              <Text style={styles.eventTitle}>{item.title}</Text>
              <Text style={styles.eventLocation}>
                📍 {item.location || "Local não informado"}
              </Text>
              <Text style={styles.eventDate}>
                🕐{" "}
                {new Date(item.start_at).toLocaleString("pt-BR", {
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 60,
    paddingHorizontal: 16,
    backgroundColor: "#F5F5F5",
  },
  header: {
    fontSize: 26,
    fontWeight: "bold",
    color: "#264653",
    marginBottom: 16,
  },
  calendarWrap: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: "#264653",
    marginTop: 20,
    marginBottom: 10,
  },
  eventCard: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    marginBottom: 12,
    borderRadius: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  accent: { width: 5, backgroundColor: "#E76F51" },
  cardBody: { flex: 1, padding: 14 },
  eventTitle: { fontSize: 17, fontWeight: "bold", color: "#222222", marginBottom: 6 },
  eventLocation: { fontSize: 14, color: "#666666", marginBottom: 4 },
  eventDate: { fontSize: 13, color: "#888888" },
  msg: { marginTop: 80, textAlign: "center" },
  empty: { textAlign: "center", color: "#888888", marginTop: 24 },
});