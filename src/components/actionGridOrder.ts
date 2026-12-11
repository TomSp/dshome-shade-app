export function actionDropIndex(from: number, count: number, columns: number, columnWidth: number, rowHeight: number, dx: number, dy: number): number {
  const column = Math.max(0, Math.min(columns - 1, (from % columns) + Math.round(dx / columnWidth)));
  const row = Math.max(0, Math.floor(from / columns) + Math.round(dy / rowHeight));
  return Math.min(count - 1, row * columns + column);
}

export function moveActionSlot<T extends { hidden: boolean }>(items: readonly (T | null)[], from: number, to: number): readonly (T | null)[] {
  const slots = items.filter((item) => !item?.hidden);
  if (from < 0 || from >= slots.length || from === to || to < 0 || to >= slots.length) return items;

  if (slots[from] === null) {
    slots.splice(from, 1);
    slots.splice(to, 0, null);
  } else if (slots[to] === null) {
    [slots[from], slots[to]] = [slots[to], slots[from]];
  } else {
    const occupied = slots.flatMap((item, index) => item === null ? [] : [index]);
    const actions = occupied.map((index) => slots[index]);
    const [moved] = actions.splice(occupied.indexOf(from), 1);
    actions.splice(occupied.indexOf(to), 0, moved);
    occupied.forEach((slot, index) => { slots[slot] = actions[index]; });
  }
  let index = 0;
  return items.map((item) => item?.hidden ? item : slots[index++]);
}
