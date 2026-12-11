import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, I18nManager, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollView } from 'react-native';

import { actionDropIndex } from './actionGridOrder';

type Point = { pageX: number; pageY: number };

type Drag = {
  id: string;
  from: number;
  to: number;
  start: Point;
  pointer: Point;
  startOffset: number;
  viewportTop?: number;
};

export function useActionDrag(count: number, columns: number, rowHeight: number, onDrop: (from: number, to: number) => void) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const geometry = useRef({ offset: 0, viewportHeight: 0, contentHeight: 0, gridWidth: 0 });
  const active = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const [translation] = useState(() => new Animated.ValueXY());

  function updateDrag() {
    const item = active.current;
    if (!item) return;
    const dx = item.pointer.pageX - item.start.pageX;
    const dy = item.pointer.pageY - item.start.pageY + geometry.current.offset - item.startOffset;
    translation.setValue({ x: dx, y: dy });
    const to = actionDropIndex(item.from, count, columns, geometry.current.gridWidth / columns, rowHeight, I18nManager.isRTL ? -dx : dx, dy);
    if (item.to !== to) {
      item.to = to;
      setDrag({ id: item.id, to });
    }
  }

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame: number;
    function scrollAtEdge() {
      const item = active.current;
      if (!item) return;
      const { contentHeight, offset, viewportHeight } = geometry.current;
      if (item.viewportTop !== undefined && contentHeight > viewportHeight) {
        const edge = 56;
        const y = item.pointer.pageY - item.viewportTop;
        const direction = y < edge ? -1 : y > viewportHeight - edge ? 1 : 0;
        const nextOffset = Math.max(0, Math.min(contentHeight - viewportHeight, offset + direction * 12));
        if (nextOffset !== offset) scroll.current?.scrollTo({ y: nextOffset, animated: false });
      }
      frame = requestAnimationFrame(scrollAtEdge);
    }
    frame = requestAnimationFrame(scrollAtEdge);
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  const cancel = useCallback(() => {
    if (!active.current) return;
    active.current = null;
    setDrag(null);
    translation.setValue({ x: 0, y: 0 });
  }, [translation]);

  function move(event: GestureResponderEvent) {
    if (!active.current) return;
    const { pageX, pageY } = event.nativeEvent;
    active.current.pointer = { pageX, pageY };
    updateDrag();
  }

  return {
    drag,
    translation,
    scroll,
    setGridWidth: (width: number) => { geometry.current.gridWidth = width; },
    setContentHeight: (height: number) => { geometry.current.contentHeight = height; },
    setViewportHeight: (height: number) => { geometry.current.viewportHeight = height; },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      geometry.current.offset = event.nativeEvent.contentOffset.y;
      updateDrag();
    },
    start: (id: string, from: number, event: GestureResponderEvent) => {
      if (active.current || !geometry.current.gridWidth) return;
      const { pageX, pageY } = event.nativeEvent;
      const point = { pageX, pageY };
      const item = { id, from, to: from, start: point, pointer: point, startOffset: geometry.current.offset } satisfies Drag;
      active.current = item;
      setDrag({ id, to: from });
      scroll.current?.getNativeScrollRef()?.measure((_x, _y, _width, _height, _pageX, top) => {
        if (active.current === item) active.current.viewportTop = top;
      });
    },
    move,
    drop: (event: GestureResponderEvent) => {
      const item = active.current;
      if (!item) return;
      move(event);
      cancel();
      onDrop(item.from, item.to);
    },
    cancel
  };
}
