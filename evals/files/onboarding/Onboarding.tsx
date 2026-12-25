import { ScrollView, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from "react-native";

// Brand: green #2F855A, clay #DD6B20, cream #FFFAF0
const PAGES = [
  { title: "Add your plants", text: "Take a photo and give each plant a name." },
  { title: "Never forget to water", text: "We remind you on the right day." },
  { title: "Watch them grow", text: "Keep a picture diary for every plant." },
];

export function Onboarding() {
  const { width } = useWindowDimensions();
  const dark = useColorScheme() === "dark";
  const color = dark ? "#FFFAF0" : "#1A202C";
  return (
    <ScrollView horizontal pagingEnabled style={{ backgroundColor: dark ? "#14201A" : "#FFFAF0" }}>
      {PAGES.map((page) => (
        <View key={page.title} style={[styles.page, { width }]}>
          {/* TODO: illustration */}
          <View style={styles.placeholder} />
          <Text style={[styles.title, { color }]}>{page.title}</Text>
          <Text style={{ color }}>{page.text}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: "center", justifyContent: "center", gap: 16, padding: 32 },
  placeholder: { width: 240, height: 240, backgroundColor: "#CBD5E0" },
  title: { fontSize: 24, fontWeight: "700" },
});
