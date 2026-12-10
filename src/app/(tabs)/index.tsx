import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { orderRooms, roomName, type DssRoom } from '../../rooms/dssRooms';
import { ReorderArrows, ReorderButton, ReorderToolbar } from '../../rooms/ReorderControls';
import { dssRegistration } from '../../settings/dss';
import { useDssLogin } from '../../settings/DssLoginPrompt';

export default function HomeScreen() {
  const { signedIn } = useDssLogin();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        {signedIn ? <RoomList /> : (
          <>
            <RoomsHeader />
            <Text style={styles.status}>Sign in to your DSS from Settings to load rooms.</Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function RoomsHeader({ onReorder }: { onReorder?: () => void }) {
  return (
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>Rooms</Text>
      {onReorder && <ReorderButton label="Reorder rooms" onPress={onReorder} />}
    </View>
  );
}

function RoomList() {
  const router = useRouter();
  const [rooms, setRooms] = useState(dssRegistration.getCachedRooms);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<{ items: readonly DssRoom[]; alphabetical: boolean }>();
  const [savingOrder, setSavingOrder] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pendingSave = useRef(false);

  useEffect(() => {
    let active = true;
    void dssRegistration.loadRooms().then(
      (presentRooms) => {
        if (active) {
          setRooms(presentRooms);
          setState('ready');
        }
      },
      () => {
        if (active) setState('error');
      }
    );
    return () => { active = false; };
  }, [attempt]);

  function moveRoom(id: number, direction: -1 | 1) {
    setDraft((current) => {
      if (!current) return current;
      const from = current.items.findIndex((room) => room.id === id);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= current.items.length) return current;

      const items = [...current.items];
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
      return { items, alphabetical: false };
    });
  }

  async function saveOrder() {
    if (!draft || pendingSave.current) return;
    pendingSave.current = true;
    setSavingOrder(true);
    setSaveError(false);
    try {
      const ids = draft.alphabetical ? [] : draft.items.map(({ id }) => id);
      setRooms(await dssRegistration.saveRoomOrder(rooms, ids));
      setDraft(undefined);
    } catch {
      setSaveError(true);
    } finally {
      pendingSave.current = false;
      setSavingOrder(false);
    }
  }

  const displayedRooms = draft?.items ?? rooms;
  const canReorder = !draft && state !== 'loading' && rooms.length > 1;

  return (
    <>
      <RoomsHeader onReorder={canReorder ? () => setDraft({ items: rooms, alphabetical: false }) : undefined} />
      {draft && (
        <ReorderToolbar
          saving={savingOrder}
          onReset={() => setDraft({ items: orderRooms(rooms), alphabetical: true })}
          onCancel={() => {
            setDraft(undefined);
            setSaveError(false);
          }}
          onSave={saveOrder}
        />
      )}
      {saveError && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>Could not save the room order. Try again.</Text>
      )}
      {displayedRooms.map((room, index) => {
        const name = roomName(room);
        if (!draft) {
          return (
            <Pressable
              key={room.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/room/[id]', params: { id: String(room.id) } })}
              style={({ pressed }) => [styles.room, pressed && styles.pressed]}
            >
              <Text style={styles.roomName}>{name}</Text>
            </Pressable>
          );
        }
        return (
          <View key={room.id} style={styles.room}>
            <Text style={styles.roomName}>{name}</Text>
            <ReorderArrows
              name={name}
              index={index}
              count={displayedRooms.length}
              saving={savingOrder}
              onMove={(direction) => moveRoom(room.id, direction)}
            />
          </View>
        );
      })}
      {state === 'loading' && rooms.length === 0 && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>Loading rooms…</Text>
      )}
      {state === 'ready' && rooms.length === 0 && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>The DSS reported no present rooms.</Text>
      )}
      {state === 'error' && !draft && (
        <View style={styles.error}>
          <Text accessibilityLiveRegion="polite" style={styles.status}>Could not load rooms.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setState('loading');
              setAttempt((previous) => previous + 1);
            }}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryLabel}>Retry</Text>
          </Pressable>
        </View>
      )}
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
  heading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 },
  title: { color: '#182b24', fontSize: 36, fontWeight: '700' },
  status: { color: '#465b51', fontSize: 15, lineHeight: 22 },
  room: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderColor: '#dce4de',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 16
  },
  roomName: { color: '#182b24', flex: 1, fontSize: 19, fontWeight: '600' },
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
