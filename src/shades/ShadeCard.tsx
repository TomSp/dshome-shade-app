import { Pressable, StyleSheet, Text, View } from 'react-native';

import { positions, type Shade, type ShadePosition } from './demo';

type Props = {
  shade: Shade;
  onPositionChange: (position: ShadePosition) => void;
};

export function ShadeCard({ shade, onPositionChange }: Props) {
  const positionLabel = shade.position === 0 ? 'Closed' : `${shade.position}% open`;

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View importantForAccessibility="no-hide-descendants" style={styles.window}>
          <View style={styles.mullion} />
          <View style={[styles.shade, { height: `${100 - shade.position}%` }]} />
        </View>
        <View style={styles.room}>
          <Text accessibilityRole="header" style={styles.roomName}>{shade.room}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.position}>{positionLabel}</Text>
        </View>
      </View>

      <View style={styles.controls}>
        {positions.map(({ label, value }) => {
          const selected = shade.position === value;
          return (
            <Pressable
              key={value}
              accessibilityLabel={`${label} shades in ${shade.room}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onPositionChange(value)}
              style={({ pressed }) => [
                styles.button,
                selected && styles.selected,
                pressed && styles.pressed
              ]}
            >
              <Text style={[styles.buttonLabel, selected && styles.selectedLabel]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#dce4de',
    borderRadius: 18,
    borderWidth: 1,
    gap: 16,
    padding: 16
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  window: {
    alignItems: 'center',
    backgroundColor: '#dcebe5',
    borderColor: '#315b4a',
    borderRadius: 5,
    borderWidth: 2,
    height: 48,
    overflow: 'hidden',
    width: 42
  },
  mullion: { backgroundColor: '#a5bfb3', height: '100%', width: 2 },
  shade: {
    backgroundColor: '#527565',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0
  },
  room: { flex: 1, gap: 2 },
  roomName: { color: '#182b24', fontSize: 19, fontWeight: '700' },
  position: { color: '#465b51', fontSize: 15 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    alignItems: 'center',
    backgroundColor: '#edf2ee',
    borderRadius: 10,
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  selected: { backgroundColor: '#225441' },
  pressed: { opacity: 0.75 },
  buttonLabel: { color: '#225441', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  selectedLabel: { color: '#ffffff' }
});
