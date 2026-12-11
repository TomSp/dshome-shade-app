import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

export function TabHeading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  title: { color: '#182b24', flexShrink: 1, fontSize: 36, fontWeight: '700' }
});
