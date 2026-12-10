import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { dssRegistration } from './dss';

type DssLoginState = {
  signedIn: boolean;
  promptLogin: () => Promise<void>;
  saveDssAddress: (address: string) => Promise<void>;
};

const DssLoginContext = createContext<DssLoginState | undefined>(undefined);

export function useDssLogin() {
  const context = useContext(DssLoginContext);
  if (!context) throw new Error('DSS login requires DssLoginProvider.');
  return context;
}

export function DssLoginProvider({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [signedIn, setSignedIn] = useState(dssRegistration.isSignedIn);
  const promptLogin = useCallback(async () => {
    try {
      if (await dssRegistration.restoreApplicationSession()) {
        setSignedIn(true);
      } else {
        setVisible(true);
      }
    } catch {
      // The shared HTTP client displays application-login failures.
      setSignedIn(false);
    }
  }, []);
  const saveDssAddress = useCallback(async (address: string) => {
    try {
      await dssRegistration.saveAddress(address);
    } finally {
      setSignedIn(dssRegistration.isSignedIn());
    }
  }, []);

  useEffect(() => {
    let active = true;
    void dssRegistration.registerSaved().then((registered) => {
      if (active && registered) return promptLogin();
    }).catch(() => undefined);
    return () => { active = false; };
  }, [promptLogin]);

  return (
    <DssLoginContext.Provider value={{ signedIn, promptLogin, saveDssAddress }}>
      {children}
      {visible && <DssLoginDialog
        close={() => setVisible(false)}
        onSuccess={() => {
          setVisible(false);
          setSignedIn(dssRegistration.isSignedIn());
        }}
      />}
    </DssLoginContext.Provider>
  );
}

function DssLoginDialog({ close, onSuccess }: { close: () => void; onSuccess: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryApplicationLogin, setRetryApplicationLogin] = useState(false);
  const [status, setStatus] = useState('');
  const pending = useRef(false);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  function cancel() {
    if (pending.current) return;
    Keyboard.dismiss();
    close();
  }

  async function submit() {
    if (pending.current) return;
    if (!retryApplicationLogin && (!username.trim() || !password)) {
      setStatus('Enter your DSS username and password.');
      return;
    }

    pending.current = true;
    setSubmitting(true);
    setStatus(retryApplicationLogin ? 'Opening the application session…' : 'Signing in…');
    setPassword('');
    Keyboard.dismiss();
    let enabling = false;
    let openingSession = retryApplicationLogin;
    try {
      if (retryApplicationLogin) {
        await dssRegistration.getApplicationSessionToken();
      } else {
        await dssRegistration.login(username, password, (phase) => {
          if (phase === 'enable-token') {
            enabling = true;
            setStatus('Enabling the application token…');
          } else {
            openingSession = true;
            setRetryApplicationLogin(true);
            setStatus('Opening the application session…');
          }
        });
      }
      onSuccess();
    } catch {
      setStatus(openingSession ? 'Could not open the application session. Try again.'
        : enabling
        ? 'The application token could not be enabled. Sign in again to retry.'
        : 'Sign-in failed. Check your credentials or connection and try again.');
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={cancel}>
      <ScrollView
        contentContainerStyle={styles.backdrop}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <View accessibilityViewIsModal style={styles.dialog}>
          <Text accessibilityRole="header" style={styles.title}>Sign in to digitalSTROM</Text>
          {!retryApplicationLogin && (
            <>
              <Text style={styles.label}>Username</Text>
              <TextInput
                accessibilityLabel="DSS username"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
                editable={!submitting}
                onChangeText={setUsername}
                onSubmitEditing={() => passwordInput.current?.focus()}
                returnKeyType="next"
                submitBehavior="submit"
                style={styles.input}
                value={username}
              />
              <Text style={styles.label}>Password</Text>
              <TextInput
                ref={passwordInput}
                accessibilityLabel="DSS password"
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect={false}
                editable={!submitting}
                onChangeText={setPassword}
                onSubmitEditing={submit}
                returnKeyType="go"
                secureTextEntry
                style={styles.input}
                value={password}
              />
            </>
          )}
          {!!status && <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" disabled={submitting} onPress={cancel} style={styles.action}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: submitting, disabled: submitting }}
              disabled={submitting}
              onPress={submit}
              style={[styles.action, styles.submit, submitting && styles.dimmed]}
            >
              <Text style={styles.submitLabel}>{retryApplicationLogin ? 'Retry sign-in' : 'Sign in'}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#182b2480'
  },
  dialog: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    gap: 8,
    maxWidth: 450,
    padding: 20,
    width: '100%'
  },
  title: { color: '#182b24', fontSize: 22, fontWeight: '700', marginBottom: 8 },
  label: { color: '#182b24', fontSize: 16, fontWeight: '600' },
  input: {
    backgroundColor: '#f4f3ed',
    borderColor: '#7c9287',
    borderRadius: 10,
    borderWidth: 1,
    color: '#182b24',
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12
  },
  status: { color: '#465b51', fontSize: 14, marginTop: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  action: { alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 14 },
  cancel: { color: '#225441', fontSize: 15, fontWeight: '600' },
  submit: { backgroundColor: '#225441', borderRadius: 10 },
  submitLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  dimmed: { opacity: 0.65 }
});
