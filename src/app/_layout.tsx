import { Link, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { dssRegistration } from '../settings/dss';
import { APPLICATION_NAME } from '../settings/dssRegistration';

export default function RootLayout() {
  useEffect(() => {
    // The HTTP client presents request failures. Settings can retry registration.
    void dssRegistration.registerSaved().catch(() => undefined);
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#f4f3ed' },
          headerTintColor: '#182b24',
          headerShadowVisible: false,
          contentStyle: { backgroundColor: '#f4f3ed' }
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: APPLICATION_NAME,
            headerRight: () => (
              <Link href="/settings" asChild>
                <Pressable style={styles.settingsLink}>
                  <Text style={styles.settingsLabel}>Settings</Text>
                </Pressable>
              </Link>
            )
          }}
        />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  settingsLink: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  settingsLabel: { color: '#225441', fontSize: 15, fontWeight: '600' }
});
