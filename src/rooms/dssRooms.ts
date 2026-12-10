import { HttpError } from '../network/http.ts';

export type DssRoom = Readonly<{ id: number; name: string }>;
export type DssDevice = Readonly<{ name: string; dsuid: string | undefined }>;
export type DssRoomDetails = DssRoom & Readonly<{ devices: readonly DssDevice[] }>;

export function roomName({ id, name }: DssRoom): string {
  return name.trim() || `Room ${id}`;
}

function compareNames(first: string, second: string): number {
  return first.localeCompare(second, undefined, { sensitivity: 'base' });
}

export function orderRooms(rooms: readonly DssRoom[], preferred: readonly number[] = []): readonly DssRoom[] {
  const positions = new Map(preferred.map((id, index) => [id, index]));
  return [...rooms].sort((a, b) => {
    const position = (positions.get(a.id) ?? preferred.length) - (positions.get(b.id) ?? preferred.length);
    return position || compareNames(roomName(a), roomName(b)) || a.id - b.id;
  });
}

export function deviceOrderKey(device: DssDevice): string {
  return device.dsuid ? `dsuid:${device.dsuid}` : `name:${device.name}`;
}

export function orderDevices(devices: readonly DssDevice[], preferred: readonly string[] = []): readonly DssDevice[] {
  const positions = new Map<string, number[]>();
  preferred.forEach((key, index) => {
    const matches = positions.get(key) ?? [];
    matches.push(index);
    positions.set(key, matches);
  });
  return devices
    .map((device) => ({ device, position: positions.get(deviceOrderKey(device))?.shift() ?? preferred.length }))
    .sort((a, b) => a.position - b.position || compareNames(a.device.name, b.device.name))
    .map(({ device }) => device);
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function readPresentZones(response: unknown) {
  const envelope = object(response);
  const zones = object(object(envelope?.result)?.apartment)?.zones;
  if (envelope?.ok !== true || !Array.isArray(zones)) {
    throw new HttpError('The DSS did not return a valid room list.');
  }

  const rooms = new Map<number, { room: DssRoom; devices: unknown }>();
  for (const value of zones) {
    const zone = object(value);
    if (zone?.isPresent === true && typeof zone.id === 'number' && Number.isSafeInteger(zone.id)
        && zone.id >= 0 && typeof zone.name === 'string') {
      rooms.set(zone.id, { room: { id: zone.id, name: zone.name }, devices: zone.devices });
    }
  }
  return rooms;
}

export function readPresentRooms(response: unknown): readonly DssRoom[] {
  return [...readPresentZones(response).values()].map(({ room }) => room);
}

export function readRoomDetails(response: unknown, id: number): DssRoomDetails | undefined {
  const zone = readPresentZones(response).get(id);
  if (!zone) return undefined;

  const devices = zone.devices === undefined ? [] : zone.devices;
  if (!Array.isArray(devices)) {
    throw new HttpError('The DSS did not return a valid device list for this room.');
  }

  const activeDevices: DssDevice[] = [];
  for (const value of devices) {
    const device = object(value);
    if (device?.isPresent === true && device.isValid === true) {
      const name = typeof device.name === 'string' ? device.name.trim() : '';
      const dsuid = typeof device.dsuid === 'string' ? device.dsuid.trim() : '';
      const alternateDsuid = typeof device.dSUID === 'string' ? device.dSUID.trim() : '';
      activeDevices.push({ name: name || 'Unnamed device', dsuid: dsuid || alternateDsuid || undefined });
    }
  }
  return { ...zone.room, devices: activeDevices };
}
