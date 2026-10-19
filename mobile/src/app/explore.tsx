import React, { useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const CATEGORIES = ["All", "Coffee", "Sports", "Beach", "Movies", "Gaming", "Shopping"];

const SAMPLE_PLANS = [
  { title: "Coffee & conversation", type: "Coffee", place: "Adyar", time: "Today · 6:30 PM", people: "3 spots" },
  { title: "Evening football", type: "Sports", place: "VIT Chennai", time: "Tomorrow · 5:30 PM", people: "5 spots" },
  { title: "Sunset at the beach", type: "Beach", place: "Besant Nagar", time: "Sat · 5:00 PM", people: "4 spots" },
  { title: "Movie night", type: "Movies", place: "Phoenix Mall", time: "Sat · 7:30 PM", people: "2 spots" },
];

export default function ExploreScreen() {
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");

  const plans = useMemo(() => {
    return SAMPLE_PLANS.filter((plan) => {
      const matchesCategory = category === "All" || plan.type === category;
      const q = query.trim().toLowerCase();
      const matchesQuery = !q || `${plan.title} ${plan.type} ${plan.place}`.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [category, query]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>DISCOVER</Text>
            <Text style={styles.title}>Explore</Text>
            <Text style={styles.subtitle}>Find plans worth leaving home for.</Text>
          </View>
          <View style={styles.headerMark}><Text style={styles.headerMarkText}>H</Text></View>
        </View>

        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search plans, places or activities"
            placeholderTextColor="#96928C"
            style={styles.searchInput}
          />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {CATEGORIES.map((item) => {
            const active = category === item;
            return (
              <TouchableOpacity key={item} onPress={() => setCategory(item)} activeOpacity={0.8} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{item}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Around you</Text>
          <Text style={styles.sectionMeta}>{plans.length} plans</Text>
        </View>

        {plans.map((plan) => (
          <TouchableOpacity key={plan.title} activeOpacity={0.9} style={styles.planCard}>
            <View style={styles.planVisual}>
              <Text style={styles.planVisualText}>{plan.type.toUpperCase()}</Text>
            </View>
            <View style={styles.planBody}>
              <View style={styles.planTopRow}>
                <Text style={styles.planType}>{plan.type.toUpperCase()}</Text>
                <Text style={styles.planPeople}>{plan.people}</Text>
              </View>
              <Text style={styles.planTitle}>{plan.title}</Text>
              <Text style={styles.planMeta}>{plan.place}</Text>
              <Text style={styles.planTime}>{plan.time}</Text>
            </View>
          </TouchableOpacity>
        ))}

        {plans.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Nothing matches that search</Text>
            <Text style={styles.emptyText}>Try another activity or clear the search.</Text>
          </View>
        )}

        <View style={styles.footerCard}>
          <Text style={styles.footerEyebrow}>A BETTER WAY TO MAKE PLANS</Text>
          <Text style={styles.footerTitle}>Less scrolling. More going out.</Text>
          <Text style={styles.footerText}>Browse plans, choose what feels right, and meet people who are already up for it.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#F7F6F3" },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 22 },
  eyebrow: { color: "#77736D", fontSize: 9, fontWeight: "900", letterSpacing: 1.8 },
  title: { color: "#171717", fontSize: 31, fontWeight: "900", letterSpacing: -0.8, marginTop: 3 },
  subtitle: { color: "#77736D", fontSize: 12, marginTop: 5 },
  headerMark: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#171717", alignItems: "center", justifyContent: "center" },
  headerMarkText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  searchBox: { height: 50, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DEDAD4", borderRadius: 15, flexDirection: "row", alignItems: "center", paddingHorizontal: 13, marginBottom: 14 },
  searchIcon: { color: "#57534E", fontSize: 22, width: 28 },
  searchInput: { flex: 1, color: "#171717", fontSize: 13 },
  chips: { gap: 8, paddingBottom: 6 },
  chip: { paddingHorizontal: 15, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: "#DCD8D2", backgroundColor: "#FFFFFF" },
  chipActive: { backgroundColor: "#171717", borderColor: "#171717" },
  chipText: { color: "#67635E", fontSize: 11, fontWeight: "700" },
  chipTextActive: { color: "#FFFFFF" },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 23, marginBottom: 12 },
  sectionTitle: { color: "#171717", fontSize: 18, fontWeight: "800" },
  sectionMeta: { color: "#89857F", fontSize: 10, fontWeight: "700" },
  planCard: { backgroundColor: "#FFFFFF", borderRadius: 20, borderWidth: 1, borderColor: "#E0DDD7", overflow: "hidden", marginBottom: 14 },
  planVisual: { height: 118, backgroundColor: "#EEECE8", alignItems: "center", justifyContent: "center" },
  planVisualText: { color: "#4A4844", fontSize: 14, fontWeight: "800", letterSpacing: 2.1 },
  planBody: { padding: 15 },
  planTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  planType: { color: "#B34E5A", fontSize: 9, fontWeight: "900", letterSpacing: 1.2 },
  planPeople: { color: "#77736D", fontSize: 9, fontWeight: "700" },
  planTitle: { color: "#171717", fontSize: 19, fontWeight: "800", marginTop: 6 },
  planMeta: { color: "#67635E", fontSize: 12, marginTop: 7 },
  planTime: { color: "#77736D", fontSize: 11, marginTop: 4 },
  empty: { paddingVertical: 50, alignItems: "center" },
  emptyTitle: { color: "#171717", fontSize: 17, fontWeight: "800" },
  emptyText: { color: "#77736D", fontSize: 12, marginTop: 6 },
  footerCard: { backgroundColor: "#171717", borderRadius: 20, padding: 20, marginTop: 8 },
  footerEyebrow: { color: "#BDB8B0", fontSize: 8, fontWeight: "900", letterSpacing: 1.5 },
  footerTitle: { color: "#FFFFFF", fontSize: 21, fontWeight: "800", marginTop: 7 },
  footerText: { color: "#BDB8B0", fontSize: 12, lineHeight: 18, marginTop: 7 },
});
