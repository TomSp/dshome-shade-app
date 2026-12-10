import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { DssLoginProvider } from '../settings/DssLoginPrompt';

export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <DssLoginProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#f4f3ed' },
          headerTintColor: '#182b24',
          headerShadowVisible: false,
          contentStyle: { backgroundColor: '#f4f3ed' }
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        <Stack.Screen name="room/[id]" options={{ title: 'Room' }} />
      </Stack>
    </DssLoginProvider>
  );
}
