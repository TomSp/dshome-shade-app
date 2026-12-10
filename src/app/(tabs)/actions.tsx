import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dssRegistration } from '../../settings/dss';
import { useDssLogin } from '../../settings/DssLoginPrompt';
import type { DssEvent } from '../../settings/dssRegistration';

export default function ActionsScreen() {
  const { signedIn } = useDssLogin();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {signedIn ? <ActionList /> : (
          <Text style={styles.status}>Sign in to your DSS from Settings to load actions.</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ActionList() {
  const [actions, setActions] = useState<readonly DssEvent[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setState('loading');
    void dssRegistration.loadEvents().then(
      (entries) => {
        if (active) {
          setActions(entries);
          setState('ready');
        }
      },
      () => {
        if (active) setState('error');
      }
    );
    return () => { active = false; };
  }, [attempt]));

  return (
    <>
      {state === 'loading' && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>Loading actions…</Text>
      )}
      {state === 'error' && (
        <View style={styles.error}>
          <Text accessibilityLiveRegion="polite" style={styles.status}>Could not load actions.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAttempt((previous) => previous + 1)}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryLabel}>Retry</Text>
          </Pressable>
        </View>
      )}
      {state === 'ready' && actions.length === 0 && <Text style={styles.status}>No actions found.</Text>}
      <View style={styles.actionButtons}>
        {actions.map(({ id, name, disabled }) => (
          <Pressable
            key={id}
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            disabled
            style={[styles.actionButton, disabled && styles.disabledAction]}
          >
            <Text style={styles.actionName}>{name}</Text>
            {disabled && <Text style={styles.status}>Disabled on DSS</Text>}
          </Pressable>
        ))}
      </View>
    </>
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
    gap: 12
  },
  status: { color: '#465b51', fontSize: 15, lineHeight: 22 },
  actionButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionButton: {
    backgroundColor: '#edf2ee',
    borderRadius: 10,
    justifyContent: 'center',
    maxWidth: '100%',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  disabledAction: { backgroundColor: '#f4f3ed', borderColor: '#dce4de', borderWidth: 1 },
  actionName: { color: '#225441', fontSize: 16, fontWeight: '600' },
  error: { alignItems: 'flex-start', gap: 8 },
  retry: {
    backgroundColor: '#225441',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16
  },
  pressed: { opacity: 0.75 },
  retryLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' }
});
