import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { moveActionSlot } from '../../components/actionGridOrder';
import { commandPressStyles, commandRipple } from '../../components/commandPressFeedback';
import { TabHeading } from '../../components/TabHeading';
import { listButtonHeight } from '../../components/listButtonHeight';
import { useActionDrag } from '../../components/useActionDrag';
import { ReorderButton, ReorderToolbar } from '../../rooms/ReorderControls';
import { dssRegistration } from '../../settings/dss';
import { useDssLogin } from '../../settings/DssLoginPrompt';
import type { DssAction, DssActionSlot } from '../../settings/dssRegistration';

export default function ActionsScreen() {
  const { signedIn } = useDssLogin();

  return (
    <SafeAreaView edges={['left', 'right']} style={styles.screen}>
      {signedIn ? <ActionList /> : (
        <ScrollView contentContainerStyle={styles.content}>
          <TabHeading title="Actions" />
          <Text style={styles.status}>Sign in to your DSS from Settings to load actions.</Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const GRID_GAP = 8;

function ActionList() {
  const { width, fontScale } = useWindowDimensions();
  const singleColumn = width < 360 || fontScale > 1.4;
  const buttonHeight = listButtonHeight(fontScale);
  const [actions, setActions] = useState<readonly DssActionSlot[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState<readonly DssActionSlot[]>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const pendingSave = useRef(false);
  const slots = (draft ?? actions).filter((action) => !action?.hidden);
  const drag = useActionDrag(slots.length, singleColumn ? 1 : 2, buttonHeight + GRID_GAP, moveSlot);
  const cancelDrag = drag.cancel;

  useFocusEffect(useCallback(() => {
    let active = true;
    setState('loading');
    setDraft(undefined);
    setSaveError(false);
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
    return () => {
      active = false;
      cancelDrag();
    };
  }, [attempt, cancelDrag]));

  function moveSlot(from: number, to: number) {
    setDraft((current) => current && moveActionSlot(current, from, to));
  }

  function setHidden(id: string, hidden: boolean) {
    setDraft((current) => {
      const action = current?.find((item) => item?.id === id);
      if (!current || !action || action.hidden === hidden) return current;
      const remaining = hidden
        ? current.map((item) => item?.id === id ? null : item)
        : current.filter((item) => item?.id !== id);
      return [...remaining, { ...action, hidden }];
    });
  }

  function removeEmptySlot(index: number) {
    setDraft((current) => {
      let slot = 0;
      return current?.filter((item) => {
        if (item?.hidden) return true;
        const remove = slot === index && item === null;
        slot += 1;
        return !remove;
      });
    });
  }

  async function saveActions() {
    if (!draft || pendingSave.current) return;
    pendingSave.current = true;
    setSaving(true);
    setSaveError(false);
    try {
      setActions(await dssRegistration.saveActionPreferences(actions, draft));
      setDraft(undefined);
    } catch {
      setSaveError(true);
    } finally {
      pendingSave.current = false;
      setSaving(false);
    }
  }

  const hiddenActions = draft?.filter((item): item is DssAction => item?.hidden === true);
  const hasActions = actions.some((action) => action !== null);

  return (
    <ScrollView
      ref={drag.scroll}
      contentContainerStyle={styles.content}
      scrollEnabled={!drag.drag}
      removeClippedSubviews={false}
      scrollEventThrottle={16}
      onLayout={(event) => drag.setViewportHeight(event.nativeEvent.layout.height)}
      onContentSizeChange={(_width, height) => drag.setContentHeight(height)}
      onScroll={drag.onScroll}
      onTouchMove={drag.move}
      onTouchEnd={drag.drop}
      onTouchCancel={drag.cancel}
    >
      <TabHeading title="Actions">
        {!draft && state === 'ready' && actions.length > 0 && (
          <ReorderButton label="Edit actions" onPress={() => setDraft(actions)} />
        )}
      </TabHeading>
      {draft && (
        <ReorderToolbar
          saving={saving}
          disabled={drag.drag !== null}
          saveLabel="Save changes"
          onCancel={() => {
            setDraft(undefined);
            setSaveError(false);
          }}
          onSave={saveActions}
        />
      )}
      {saveError && (
        <Text accessibilityLiveRegion="polite" style={styles.status}>Could not save your changes. Try again.</Text>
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
      {state === 'ready' && !hasActions && <Text style={styles.status}>No actions found.</Text>}
      {!draft && state === 'ready' && hasActions && !slots.some(Boolean) && (
        <Text style={styles.status}>All actions are hidden. Use Edit actions to show them again.</Text>
      )}
      <View style={styles.actionButtons} onLayout={(event) => drag.setGridWidth(event.nativeEvent.layout.width)}>
        {slots.map((action, index) => {
          const key = action ? `action:${action.id}` : `empty:${index}`;
          if (!action && !draft) {
            return <View key={key} style={[styles.actionCell, singleColumn && styles.fullWidth, { height: buttonHeight }]} />;
          }
          const name = action?.name ?? 'Empty slot';
          const disabled = action?.disabled;
          const canRun = !draft && state === 'ready' && action !== null && !disabled;
          const lifted = drag.drag?.id === key;
          return (
            <Animated.View key={key} style={[
              styles.actionCell, singleColumn && styles.fullWidth,
              lifted && [styles.liftedCell, { transform: drag.translation.getTranslateTransform() }]
            ]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={disabled ? `${name}, disabled on DSS` : name}
                accessibilityHint={draft ? 'Press and hold to drag this action.' : undefined}
                accessibilityActions={draft && !saving ? [
                  ...(index > 0 ? [{ name: 'decrement', label: 'Move earlier' }] : []),
                  ...(index < slots.length - 1 ? [{ name: 'increment', label: 'Move later' }] : [])
                ] : undefined}
                onAccessibilityAction={(event) => {
                  const { actionName } = event.nativeEvent;
                  if (draft && !saving && !drag.drag) {
                    if (actionName === 'decrement') moveSlot(index, index - 1);
                    if (actionName === 'increment') moveSlot(index, index + 1);
                  }
                }}
                disabled={draft ? saving : !canRun}
                onPress={canRun ? () => { void dssRegistration.raiseAction(action.id).catch(() => undefined); } : undefined}
                android_ripple={canRun ? commandRipple : undefined}
                delayLongPress={275}
                onLongPress={draft ? (event) => drag.start(key, index, event) : undefined}
                style={({ pressed }) => [
                  styles.actionButton, disabled && styles.disabledAction, { height: buttonHeight },
                  draft && styles.editableButton,
                  !action && styles.emptySlot,
                  drag.drag?.to === index && styles.dropTarget,
                  lifted && styles.liftedButton,
                  canRun && commandPressStyles.clip,
                  canRun && pressed && commandPressStyles.pressed
                ]}
              >
                <Text numberOfLines={disabled ? 1 : 2} style={action ? styles.actionName : styles.actionStatus}>{name}</Text>
                {disabled && <Text numberOfLines={1} style={styles.actionStatus}>Disabled on DSS</Text>}
              </Pressable>
              {draft && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={action ? `Hide ${name}` : `Remove empty slot ${index + 1}`}
                  disabled={saving || drag.drag !== null}
                  onPress={() => action ? setHidden(action.id, true) : removeEmptySlot(index)}
                  style={styles.hideButton}
                >
                  <Text style={styles.cross}>×</Text>
                </Pressable>
              )}
            </Animated.View>
          );
        })}
      </View>
      {draft && (
        <Pressable
          accessibilityRole="button"
          disabled={saving || drag.drag !== null}
          onPress={() => setDraft((current) => current && [...current, null])}
          style={[styles.visibilityButton, styles.addSlot]}
        >
          <Text style={styles.visibilityLabel}>Add empty slot</Text>
        </Pressable>
      )}
      {!!hiddenActions?.length && (
        <View style={styles.hiddenList}>
          <Text accessibilityRole="header" style={styles.actionName}>Hidden actions</Text>
          {hiddenActions.map(({ id, name }) => (
            <View key={id} style={[styles.actionButton, styles.hiddenRow]}>
              <Text style={styles.hiddenName}>{name}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Show ${name}`}
                disabled={saving || drag.drag !== null}
                onPress={() => setHidden(id, false)}
                style={styles.visibilityButton}
              >
                <Text style={styles.visibilityLabel}>Show</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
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
  actionButtons: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -GRID_GAP / 2, rowGap: GRID_GAP, zIndex: 1 },
  actionCell: { width: '50%', paddingHorizontal: GRID_GAP / 2 },
  fullWidth: { width: '100%' },
  actionButton: {
    backgroundColor: '#ffffff',
    borderColor: '#dce4de',
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8
  },
  disabledAction: { backgroundColor: '#f4f3ed' },
  actionName: { color: '#182b24', fontSize: 16, fontWeight: '600', lineHeight: 20, includeFontPadding: false },
  actionStatus: { color: '#465b51', fontSize: 14, lineHeight: 18, includeFontPadding: false },
  editableButton: { paddingEnd: 40 },
  emptySlot: { backgroundColor: '#f4f3ed', borderColor: '#8fa69b', borderStyle: 'dashed' },
  addSlot: { alignSelf: 'flex-start' },
  liftedCell: { zIndex: 2 },
  liftedButton: { elevation: 5, opacity: 0.9 },
  dropTarget: { borderColor: '#225441' },
  hideButton: { position: 'absolute', top: 0, end: GRID_GAP / 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cross: { color: '#225441', fontSize: 20, fontWeight: '600' },
  hiddenList: { gap: 8 },
  hiddenRow: { alignItems: 'center', flexDirection: 'row', gap: 8, paddingVertical: 0 },
  hiddenName: { color: '#182b24', flex: 1, fontSize: 16, fontWeight: '600' },
  visibilityButton: { justifyContent: 'center', minHeight: 48, paddingHorizontal: 12 },
  visibilityLabel: { color: '#225441', fontSize: 15, fontWeight: '600' },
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
