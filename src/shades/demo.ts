export type ShadePosition = 0 | 50 | 100;

export type Shade = {
  id: string;
  room: string;
  position: ShadePosition;
};

export const demoShades: readonly Shade[] = [
  { id: 'living', room: 'Living room', position: 50 },
  { id: 'bedroom', room: 'Bedroom', position: 0 },
  { id: 'office', room: 'Office', position: 100 }
];

export const positions: readonly { label: string; value: ShadePosition }[] = [
  { label: 'Open', value: 100 },
  { label: 'Half open', value: 50 },
  { label: 'Close', value: 0 }
];
