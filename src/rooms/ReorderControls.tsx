import { Pressable, StyleSheet, Text, View } from 'react-native';

export function ReorderButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <View style={styles.icon}>
        <View style={styles.line} />
        <View style={styles.line} />
        <View style={styles.line} />
      </View>
    </Pressable>
  );
}

export function ReorderToolbar({ saving, disabled = false, saveLabel = 'Save order', onReset, onCancel, onSave }: {
  saving: boolean;
  disabled?: boolean;
  saveLabel?: string;
  onReset?: () => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const unavailable = saving || disabled;
  return (
    <View style={styles.actions}>
      {onReset && (
        <Pressable accessibilityRole="button" disabled={unavailable} onPress={onReset} style={styles.textAction}>
          <Text style={styles.actionLabel}>Reset to alphabetical</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" disabled={unavailable} onPress={onCancel} style={styles.textAction}>
        <Text style={styles.actionLabel}>Cancel</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy: saving, disabled: unavailable }}
        disabled={unavailable}
        onPress={onSave}
        style={[styles.save, unavailable && styles.disabled]}
      >
        <Text style={styles.saveLabel}>{saving ? 'Saving…' : saveLabel}</Text>
      </Pressable>
    </View>
  );
}

const moves = [
  { direction: -1, label: 'up', symbol: '↑' },
  { direction: 1, label: 'down', symbol: '↓' }
] as const;

export function ReorderArrows({ name, index, count, saving, onMove }: {
  name: string;
  index: number;
  count: number;
  saving: boolean;
  onMove: (direction: -1 | 1) => void;
}) {
  return (
    <View style={styles.actions}>
      {moves.map(({ direction, label, symbol }) => {
        const target = index + direction;
        const disabled = saving || target < 0 || target >= count;
        return (
          <Pressable
            key={direction}
            accessibilityRole="button"
            accessibilityLabel={`Move ${name} ${label}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onMove(direction)}
            style={({ pressed }) => [styles.iconButton, disabled && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={styles.moveLabel}>{symbol}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  icon: { gap: 4 },
  line: { backgroundColor: '#225441', borderRadius: 1, height: 2, width: 20 },
  iconButton: {
    alignItems: 'center',
    backgroundColor: '#edf2ee',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 48
  },
  textAction: { justifyContent: 'center', minHeight: 48, paddingHorizontal: 8 },
  actionLabel: { color: '#225441', fontSize: 15, fontWeight: '600' },
  moveLabel: { color: '#225441', fontSize: 20, fontWeight: '600' },
  save: { backgroundColor: '#225441', borderRadius: 10, justifyContent: 'center', minHeight: 48, paddingHorizontal: 16 },
  saveLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.75 }
});
