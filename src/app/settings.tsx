import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import appConfig from '../../app.json';
import { dssRegistration, hasDssNativeLogging, loadDssSettings } from '../settings/dss';
import { isIpv4Address } from '../settings/dssAddress';
import { useDssLogin } from '../settings/DssLoginPrompt';

export default function SettingsScreen() {
  const { signedIn, promptLogin, saveDssAddress } = useDssLogin();
  const [address, setAddress] = useState('');
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const [nativeLoggingAvailable] = useState(hasDssNativeLogging);
  const pendingSave = useRef(false);
  const addressLocked = signedIn && !editingAddress;

  useEffect(() => {
    let active = true;

    loadDssSettings().then(
      (settings) => {
        if (active) {
          setAddress(settings.address);
          setLoadState('ready');
        }
      },
      () => {
        if (active) {
          setLoadState('error');
        }
      }
    );

    return () => { active = false; };
  }, [loadAttempt]);

  async function saveAddress() {
    if (addressLocked || loadState !== 'ready' || pendingSave.current) {
      return;
    }

    const value = address.trim();
    if (value && !isIpv4Address(value)) {
      setFeedback({ text: 'Enter an IPv4 address such as 192.168.1.50.', error: true });
      return;
    }
    pendingSave.current = true;
    setSaving(true);
    setFeedback(undefined);
    try {
      await saveDssAddress(value);
      setAddress(value);
      setEditingAddress(false);
      Keyboard.dismiss();
      if (value) {
        setFeedback({ text: 'Checking DSS registration…' });
        try {
          const registered = await dssRegistration.registerSaved();
          if (registered) promptLogin();
          setFeedback(registered
            ? { text: 'Application token stored. Sign in to enable it.' }
            : { text: 'DSS certificate declined. Clear the saved address to start setup again.', error: true });
        } catch {
          setFeedback({ text: 'Address saved. Registration failed. Save again to retry.', error: true });
        }
      } else {
        setFeedback({ text: 'DSS IP address cleared.' });
      }
    } catch {
      setFeedback({ text: 'Could not save the DSS settings. Try again.', error: true });
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  }

  const disabled = loadState !== 'ready' || saving;
  const readyMessage = addressLocked
    ? 'Signed in. Application token enabled.'
    : feedback?.text ?? 'To remove a saved address, clear the field and save.';
  const loadMessage = loadState === 'loading'
    ? 'Loading the saved address…'
    : 'Could not load the saved address.';

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>digitalSTROM Server</Text>
          {!nativeLoggingAvailable && (
            <Text style={[styles.hint, styles.error]}>
              This Android build is missing the current DSS logging module. Rebuild and install ds Home Shade Test.
            </Text>
          )}
          <Text style={styles.label}>Local DSS IP address</Text>
          <Text style={styles.hint}>Enter the server’s IPv4 address on your home network.</Text>
          <TextInput
            accessibilityLabel="Local DSS IP address"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
            accessibilityState={{ disabled: disabled || addressLocked }}
            editable={!disabled && !addressLocked}
            onChangeText={(text) => {
              setAddress(text);
              setFeedback(undefined);
            }}
            onSubmitEditing={saveAddress}
            placeholder="192.168.1.50"
            placeholderTextColor="#596b62"
            returnKeyType="done"
            style={[styles.input, addressLocked && styles.lockedInput]}
            value={address}
          />
          {loadState === 'error' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setLoadState('loading');
                setLoadAttempt((attempt) => attempt + 1);
              }}
              style={styles.button}
            >
              <Text style={styles.buttonLabel}>Retry</Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled, busy: saving }}
              disabled={disabled}
              onPress={addressLocked ? () => {
                setEditingAddress(true);
                setFeedback(undefined);
              } : saveAddress}
              style={({ pressed }) => [styles.button, (disabled || pressed) && styles.dimmed]}
            >
              <Text style={styles.buttonLabel}>
                {saving ? 'Saving…' : addressLocked ? 'Change address' : 'Save address'}
              </Text>
            </Pressable>
          )}
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.hint, (loadState === 'error' || (!addressLocked && feedback?.error)) && styles.error]}
          >
            {loadState === 'ready' ? readyMessage : loadMessage}
          </Text>
        </View>
        <Text style={styles.version}>Version {appConfig.expo.version}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    alignSelf: 'center',
    flexGrow: 1,
    maxWidth: 640,
    padding: 20,
    width: '100%'
  },
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#dce4de',
    borderRadius: 18,
    borderWidth: 1,
    gap: 10,
    padding: 16
  },
  heading: { color: '#182b24', fontSize: 23, fontWeight: '700', marginBottom: 4 },
  label: { color: '#182b24', fontSize: 16, fontWeight: '600' },
  hint: { color: '#465b51', fontSize: 14, lineHeight: 20 },
  version: { color: '#465b51', fontSize: 14, marginTop: 'auto', paddingTop: 16, textAlign: 'right' },
  error: { color: '#9e2727' },
  input: {
    backgroundColor: '#f4f3ed',
    borderColor: '#7c9287',
    borderRadius: 10,
    borderWidth: 1,
    color: '#182b24',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  lockedInput: { backgroundColor: '#e9eee9' },
  button: {
    alignItems: 'center',
    backgroundColor: '#225441',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  dimmed: { opacity: 0.65 },
  buttonLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' }
});
