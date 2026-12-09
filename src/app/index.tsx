import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { demoShades, type ShadePosition } from '../shades/demo';
import { ShadeCard } from '../shades/ShadeCard';

export default function HomeScreen() {
  const [shades, setShades] = useState(demoShades);

  function setPosition(id: string, position: ShadePosition) {
    setShades((current) =>
      current.map((shade) => shade.id === id ? { ...shade, position } : shade)
    );
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={styles.title}>Shades</Text>
          <Text style={styles.description}>Demo mode · Controls simulate shade movement.</Text>
        </View>

        {shades.map((shade) => (
          <ShadeCard
            key={shade.id}
            shade={shade}
            onPositionChange={(position) => setPosition(shade.id, position)}
          />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 14
  },
  intro: { gap: 6, marginBottom: 6 },
  title: { color: '#182b24', fontSize: 36, fontWeight: '700' },
  description: { color: '#465b51', fontSize: 15, lineHeight: 22 }
});
