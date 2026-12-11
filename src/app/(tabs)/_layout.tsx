import { Link } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { APPLICATION_NAME } from '../../settings/dssRegistration';

export const unstable_settings = { anchor: 'index' };

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const bottomPadding = bottom + 12;
  const tabHeight = 48 + 24 * Math.max(1, fontScale);

  return (
    <Tabs
      screenOptions={{
        title: APPLICATION_NAME,
        headerStyle: { backgroundColor: '#f4f3ed' },
        headerTintColor: '#182b24',
        headerShadowVisible: false,
        headerRight: () => (
          <Link href="/settings" asChild>
            <Pressable style={styles.settingsLink}>
              <Text style={styles.settingsLabel}>Settings</Text>
            </Pressable>
          </Link>
        ),
        sceneStyle: { backgroundColor: '#f4f3ed' },
        tabBarActiveTintColor: '#225441',
        tabBarInactiveTintColor: '#465b51',
        tabBarActiveBackgroundColor: '#edf2ee',
        tabBarStyle: [styles.tabBar, { height: tabHeight + bottomPadding, paddingBottom: bottomPadding }],
        tabBarIconStyle: { width: 30, height: 30 },
        tabBarLabelStyle: { fontSize: 16, fontWeight: '600' }
      }}
    >
      <Tabs.Screen name="index" options={{
        tabBarLabel: 'Rooms',
        tabBarIcon: ({ color }) => <Text accessible={false} allowFontScaling={false} style={[styles.tabIcon, { color }]}>▦</Text>
      }} />
      <Tabs.Screen name="actions" options={{
        tabBarLabel: 'Actions',
        tabBarIcon: ({ color }) => <Text accessible={false} allowFontScaling={false} style={[styles.tabIcon, { color }]}>▸</Text>
      }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  settingsLink: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8 },
  settingsLabel: { color: '#225441', fontSize: 15, fontWeight: '600' },
  tabBar: { backgroundColor: '#ffffff', borderTopColor: '#dce4de' },
  tabIcon: { fontSize: 26, lineHeight: 28 }
});
