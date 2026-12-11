import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { commandPressStyles, commandRipple } from '../../components/commandPressFeedback';
import { deviceOrderKey, orderDevices, roomName, type DssDevice, type DssRoomDetails } from '../../rooms/dssRooms';
import { ReorderArrows, ReorderButton, ReorderToolbar } from '../../rooms/ReorderControls';
import { dssRegistration } from '../../settings/dss';
import { useDssLogin } from '../../settings/DssLoginPrompt';

type RoomState =
  | { status: 'loading' | 'error' | 'unavailable' }
  | { status: 'ready'; room: DssRoomDetails };

const deviceActions = [
  { label: 'Move up', icon: 'upIcon', sceneNumber: 5 },
  { label: 'Move down', icon: 'downIcon', sceneNumber: 0 },
  { label: 'Stop', icon: 'stopIcon', sceneNumber: 15 }
] as const;

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { signedIn } = useDssLogin();
  const roomId = typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : NaN;
  const validId = Number.isSafeInteger(roomId);
  const [state, setState] = useState<RoomState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<{ room: DssRoomDetails; items: readonly DssDevice[]; alphabetical: boolean }>();
  const [savingOrder, setSavingOrder] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pendingSave = useRef(false);

  useEffect(() => {
    if (!signedIn || !validId) return;
    let active = true;
    void dssRegistration.loadRoomDetails(roomId).then(
      (room) => {
        if (active) setState(room ? { status: 'ready', room } : { status: 'unavailable' });
      },
      () => {
        if (active) setState({ status: 'error' });
      }
    );
    return () => { active = false; };
  }, [attempt, roomId, signedIn, validId]);

  const room = signedIn && state.status === 'ready' && state.room.id === roomId ? state.room : undefined;
  const editing = draft && draft.room === room ? draft : undefined;
  const devices = editing?.items ?? room?.devices;
  const cachedRoom = dssRegistration.getCachedRooms().find(({ id }) => id === roomId);
  const title = validId ? roomName(room ?? cachedRoom ?? { id: roomId, name: '' }) : 'Room';

  function moveDevice(device: DssDevice, direction: -1 | 1) {
    setDraft((current) => {
      if (!current || current.room !== room) return current;
      const from = current.items.indexOf(device);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.items.length) return current;
      const items = [...current.items];
      items.splice(from, 1);
      items.splice(to, 0, device);
      return { ...current, items, alphabetical: false };
    });
  }

  async function saveOrder() {
    if (!editing || pendingSave.current) return;
    pendingSave.current = true;
    setSavingOrder(true);
    setSaveError(false);
    try {
      const order = editing.alphabetical ? [] : editing.items.map(deviceOrderKey);
      const orderedRoom = await dssRegistration.saveDeviceOrder(editing.room, order);
      setState((current) => current.status === 'ready' && current.room === editing.room
        ? { status: 'ready', room: orderedRoom }
        : current);
      setDraft(undefined);
    } catch {
      setSaveError(true);
    } finally {
      pendingSave.current = false;
      setSavingOrder(false);
    }
  }

  let statusMessage: string | undefined;
  if (!validId || state.status === 'unavailable') {
    statusMessage = 'This room is no longer available.';
  } else if (!signedIn) {
    statusMessage = 'Sign in to your DSS from Settings to load devices.';
  } else if (state.status === 'loading') {
    statusMessage = 'Loading devices…';
  } else if (state.status === 'error') {
    statusMessage = 'Could not load devices.';
  } else if (!room?.devices.length) {
    statusMessage = 'No active devices in this room.';
  }

  return (
    <SafeAreaView edges={['left', 'right', 'bottom']} style={styles.screen}>
      <Stack.Screen options={{
        title,
        headerRight: room && room.devices.length > 1 && !editing && !savingOrder ? () => (
          <ReorderButton label="Reorder devices" onPress={() => {
            setSaveError(false);
            setDraft({ room, items: room.devices, alphabetical: false });
          }} />
        ) : undefined
      }} />
      <ScrollView contentContainerStyle={styles.content}>
        {statusMessage && (
          <Text accessibilityLiveRegion="polite" style={styles.status}>{statusMessage}</Text>
        )}
        {signedIn && validId && state.status === 'error' && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setState({ status: 'loading' });
              setAttempt((previous) => previous + 1);
            }}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryLabel}>Retry</Text>
          </Pressable>
        )}
        {editing && (
          <ReorderToolbar
            saving={savingOrder}
            onReset={() => setDraft({ ...editing, items: orderDevices(editing.room.devices), alphabetical: true })}
            onCancel={() => {
              setDraft(undefined);
              setSaveError(false);
            }}
            onSave={saveOrder}
          />
        )}
        {editing && saveError && (
          <Text accessibilityLiveRegion="polite" style={styles.status}>Could not save the device order. Try again.</Text>
        )}
        {devices?.map((device, index) => {
          const { name, dsuid } = device;
          return (
            <View key={editing ? editing.room.devices.indexOf(device) : index} style={styles.device}>
              <Text style={styles.deviceName}>{name}</Text>
              {editing ? (
                <ReorderArrows
                  name={name}
                  index={index}
                  count={devices.length}
                  saving={savingOrder}
                  onMove={(direction) => moveDevice(device, direction)}
                />
              ) : (
                <View style={styles.deviceActions}>
                  {deviceActions.map(({ label, icon, sceneNumber }) => (
                    <Pressable
                      key={icon}
                      accessibilityRole="button"
                      accessibilityLabel={`${label} — ${name}`}
                      accessibilityState={{ disabled: !dsuid }}
                      disabled={!dsuid}
                      android_ripple={dsuid ? commandRipple : undefined}
                      onPress={() => {
                        if (dsuid) void dssRegistration.callDeviceScene(roomId, dsuid, sceneNumber).catch(() => undefined);
                      }}
                      style={({ pressed }) => [
                        styles.deviceButton, commandPressStyles.clip,
                        !dsuid && styles.disabled, !!dsuid && pressed && commandPressStyles.pressed
                      ]}
                    >
                      <View style={styles[icon]} />
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          );
        })}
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
    gap: 12
  },
  status: { color: '#465b51', fontSize: 15, lineHeight: 22 },
  device: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#dce4de',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 12
  },
  deviceName: { color: '#182b24', flex: 1, fontSize: 19, fontWeight: '600' },
  deviceActions: { flexDirection: 'row', gap: 4 },
  deviceButton: {
    alignItems: 'center',
    backgroundColor: '#edf2ee',
    borderColor: 'transparent',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 48,
    minWidth: 48
  },
  upIcon: {
    borderBottomColor: '#65796d',
    borderBottomWidth: 12,
    borderLeftColor: 'transparent',
    borderLeftWidth: 8,
    borderRightColor: 'transparent',
    borderRightWidth: 8,
    height: 0,
    width: 0
  },
  downIcon: {
    borderLeftColor: 'transparent',
    borderLeftWidth: 8,
    borderRightColor: 'transparent',
    borderRightWidth: 8,
    borderTopColor: '#65796d',
    borderTopWidth: 12,
    height: 0,
    width: 0
  },
  stopIcon: { backgroundColor: '#65796d', borderRadius: 1, height: 12, width: 12 },
  retry: {
    alignSelf: 'flex-start',
    backgroundColor: '#225441',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.55 },
  retryLabel: { color: '#ffffff', fontSize: 15, fontWeight: '600' }
});
