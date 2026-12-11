import { createHttpClient, HttpError, runHttpTransport, type HttpResponse } from '../network/http.ts';
import { orderDevices, orderRooms, readPresentRooms, readRoomDetails, type DssRoom, type DssRoomDetails } from '../rooms/dssRooms.ts';
import { DSS_PORT, isIpv4Address } from './dssAddress.ts';

export const APPLICATION_NAME = 'ds Home Shade';

export type DssSettings = {
  address: string;
  fingerprint?: string;
  certificateDeclined?: boolean;
  applicationTokenEnabled?: boolean;
};

export type RegistrationSkipReason = 'no-address' | 'certificate-declined' | 'saved-token';
export type DssEvent = Readonly<{ id: string; name: string; disabled: boolean }>;
export type DssAction = DssEvent & Readonly<{ hidden: boolean }>;
export type DssActionSlot = DssAction | null;
export type ActionPreferences = Readonly<{ order: readonly (string | null)[]; hidden: readonly string[] }>;

type Dependencies = {
  deviceModel?: string;
  loadSettings(): Promise<DssSettings>;
  saveSettings(settings: DssSettings): Promise<void>;
  probeCertificate(address: string): Promise<string>;
  confirmCertificate(address: string, fingerprint: string): Promise<boolean>;
  requestToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  logLoginResponse?(status: number, summary: string): void;
  requestEnableToken(url: string, fingerprint: string): Promise<HttpResponse>;
  requestApplicationLogin(url: string, fingerprint: string): Promise<HttpResponse>;
  requestApartmentStructure(url: string, fingerprint: string): Promise<HttpResponse>;
  requestDeviceScene(url: string, fingerprint: string): Promise<HttpResponse>;
  requestEvents(url: string, fingerprint: string): Promise<HttpResponse>;
  requestRaiseEvent(url: string, fingerprint: string): Promise<HttpResponse>;
  loadRoomOrder(server: string): Promise<readonly number[]>;
  storeRoomOrder(server: string, order: readonly number[]): Promise<void>;
  loadDeviceOrder(server: string, roomId: number): Promise<readonly string[]>;
  storeDeviceOrder(server: string, roomId: number, order: readonly string[]): Promise<void>;
  loadActionPreferences(server: string): Promise<ActionPreferences | undefined>;
  storeActionPreferences(server: string, preferences: ActionPreferences): Promise<void>;
  showHttpError(message: string): void;
  logRegistrationSkipped?(reason: RegistrationSkipReason): void;
  hasToken(server: string): Promise<boolean>;
  getApplicationToken(server: string): Promise<string | null>;
  storeToken(server: string, token: string): Promise<void>;
  clearToken(): Promise<void>;
};

function isFingerprint(value: string): boolean {
  return value.length === 64 && !/[^0-9a-f]/.test(value);
}

function readToken(response: unknown, field: 'applicationToken' | 'token'): string {
  const label = field === 'applicationToken' ? 'application token' : 'session token';
  if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true
    || !('result' in response) || !response.result || typeof response.result !== 'object') {
    throw new HttpError(`The DSS did not return a valid ${label}.`);
  }

  const token = (response.result as Record<string, unknown>)[field];
  if (typeof token !== 'string' || !token.trim() || token !== token.trim() || token.length > 2048) {
    throw new HttpError(`The DSS did not return a valid ${label}.`);
  }
  return token;
}

function summarizeLoginResponse(response: unknown, safeMessage: string | undefined): string {
  if (!response || typeof response !== 'object' || Array.isArray(response)) {
    return 'No JSON response object';
  }

  const { ok, result } = response as Record<string, unknown>;
  const hasToken = result && typeof result === 'object' && 'token' in result;
  return JSON.stringify({
    ok: typeof ok === 'boolean' ? ok : undefined,
    result: hasToken ? { token: '[redacted]' } : undefined,
    message: safeMessage
  });
}

function readEvents(response: unknown): readonly DssEvent[] {
  if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true
      || !('result' in response) || !response.result || typeof response.result !== 'object'
      || !('events' in response.result) || !Array.isArray(response.result.events)) {
    throw new HttpError('The DSS did not return a valid event list.');
  }

  const events = new Map<string, DssEvent>();
  const entries: unknown[] = response.result.events;
  for (const event of entries) {
    if (event && typeof event === 'object' && 'id' in event && typeof event.id === 'string' && event.id.trim()
        && 'name' in event && typeof event.name === 'string' && event.name.trim()
        && 'disabled' in event && typeof event.disabled === 'boolean') {
      events.set(event.id, { id: event.id, name: event.name, disabled: event.disabled });
    }
  }
  return [...events.values()];
}

export function createDssRegistration(dependencies: Dependencies) {
  const requestJson = createHttpClient(dependencies.showHttpError);
  let queue = Promise.resolve();
  let sessionToken: string | undefined;
  let rooms: readonly DssRoom[] = [];
  let roomServer: string | undefined;
  let actionList: { server: string; items: readonly DssActionSlot[]; preferences?: ActionPreferences } | undefined;
  const roomDetails = new Map<number, DssRoomDetails>();

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function registeredServer({ address, fingerprint, certificateDeclined }: DssSettings) {
    if (isIpv4Address(address) && fingerprint && isFingerprint(fingerprint) && !certificateDeclined) {
      const id = JSON.stringify([address, fingerprint]);
      const applicationToken = await dependencies.getApplicationToken(id);
      if (applicationToken) {
        return { id, fingerprint, applicationToken, origin: `https://${address}:${DSS_PORT}` };
      }
    }
    throw new Error('The DSS must be registered before signing in.');
  }

  async function loginApplication({ origin, applicationToken, fingerprint }: Awaited<ReturnType<typeof registeredServer>>) {
    sessionToken = undefined;
    const query = `loginToken=${encodeURIComponent(applicationToken)}`;
    sessionToken = await requestJson(
      () => dependencies.requestApplicationLogin(`${origin}/json/system/loginApplication?${query}`, fingerprint),
      (response) => readToken(response, 'token'),
      { sensitiveValues: [applicationToken], rejectionMessage: 'The DSS rejected the application login.' }
    );
    return sessionToken;
  }

  async function requestApartmentStructure<T>(
    server: Awaited<ReturnType<typeof registeredServer>>,
    readStructure: (response: unknown) => T
  ): Promise<T> {
    const token = await loginApplication(server);
    const url = `${server.origin}/json/apartment/getStructure?token=${encodeURIComponent(token)}`;
    return requestJson(
      () => dependencies.requestApartmentStructure(url, server.fingerprint),
      readStructure,
      { sensitiveValues: [token] }
    );
  }

  return {
    saveAddress(address: string) {
      return enqueue(async () => {
        if (address && !isIpv4Address(address)) {
          throw new Error('Invalid DSS address.');
        }
        const previous = await dependencies.loadSettings();
        if (address === previous.address) return;

        await dependencies.clearToken();
        sessionToken = undefined;
        rooms = [];
        roomServer = undefined;
        roomDetails.clear();
        actionList = undefined;
        await dependencies.saveSettings({ address });
      });
    },

    registerSaved() {
      return enqueue(async () => {
        const settings = await dependencies.loadSettings();
        if (!settings.address) {
          dependencies.logRegistrationSkipped?.('no-address');
          return false;
        }
        if (!isIpv4Address(settings.address) ||
            (settings.fingerprint && !isFingerprint(settings.fingerprint))) {
          throw new Error('Invalid DSS settings.');
        }
        if (settings.certificateDeclined) {
          dependencies.logRegistrationSkipped?.('certificate-declined');
          return false;
        }

        let fingerprint = settings.fingerprint;
        if (!fingerprint) {
          const offered = await runHttpTransport(
            () => dependencies.probeCertificate(settings.address),
            dependencies.showHttpError
          );
          if (!isFingerprint(offered)) {
            const error = new HttpError('The DSS did not present a valid certificate fingerprint.');
            dependencies.showHttpError(error.message);
            throw error;
          }
          if (!(await dependencies.confirmCertificate(settings.address, offered))) {
            await dependencies.saveSettings({ address: settings.address, certificateDeclined: true });
            return false;
          }
          await dependencies.saveSettings({ address: settings.address, fingerprint: offered });
          fingerprint = offered;
        }

        const server = JSON.stringify([settings.address, fingerprint]);
        if (await dependencies.hasToken(server)) {
          dependencies.logRegistrationSkipped?.('saved-token');
          return true;
        }
        sessionToken = undefined;
        rooms = [];
        roomServer = undefined;
        roomDetails.clear();
        actionList = undefined;

        const model = dependencies.deviceModel?.trim();
        const applicationName = model && model.toLowerCase() !== 'unknown'
          ? `${model}: ${APPLICATION_NAME}`
          : APPLICATION_NAME;
        const query = encodeURIComponent(applicationName);
        const url = `https://${settings.address}:${DSS_PORT}/json/system/requestApplicationToken?applicationName=${query}`;
        const token = await requestJson(
          () => dependencies.requestToken(url, fingerprint),
          (response) => readToken(response, 'applicationToken')
        );
        await dependencies.saveSettings({ address: settings.address, fingerprint, applicationTokenEnabled: false });
        await dependencies.storeToken(server, token);
        return true;
      });
    },

    getSessionToken() {
      return sessionToken;
    },

    isSignedIn() {
      return !!sessionToken;
    },

    restoreApplicationSession() {
      return enqueue(async () => {
        if (sessionToken) return true;
        const settings = await dependencies.loadSettings();
        if (!settings.address || settings.applicationTokenEnabled === false) return false;
        try {
          await loginApplication(await registeredServer(settings));
        } catch (error) {
          // Older builds stored tokens without recording whether they had been enabled.
          if (settings.applicationTokenEnabled === undefined) return false;
          throw error;
        }
        if (settings.applicationTokenEnabled === undefined) {
          await dependencies.saveSettings({ ...settings, applicationTokenEnabled: true });
        }
        return true;
      });
    },

    getApplicationSessionToken() {
      return enqueue(async () => loginApplication(await registeredServer(await dependencies.loadSettings())));
    },

    getCachedRooms() {
      return rooms;
    },

    loadRooms() {
      return enqueue(async () => {
        const server = await registeredServer(await dependencies.loadSettings());
        const presentRooms = await requestApartmentStructure(server, readPresentRooms);
        const preferredOrder = await dependencies.loadRoomOrder(server.id).catch(() => []);
        rooms = orderRooms(presentRooms, preferredOrder);
        roomServer = server.id;
        return rooms;
      });
    },

    loadEvents() {
      return enqueue(async () => {
        const server = await registeredServer(await dependencies.loadSettings());
        const token = await loginApplication(server);
        const query = encodeURIComponent('/usr/events/*(id,name,disabled)');
        const url = `${server.origin}/json/property/query?query=${query}&token=${encodeURIComponent(token)}`;
        const events = await requestJson(() => dependencies.requestEvents(url, server.fingerprint), readEvents, {
          sensitiveValues: [token],
          rejectionMessage: 'The DSS rejected the event query.'
        });
        const preferences = await dependencies.loadActionPreferences(server.id).catch(() => undefined);
        const hidden = new Set(preferences?.hidden);
        const remaining = new Map(events.map((event) => [event.id, { ...event, hidden: hidden.has(event.id) }]));
        const items: DssActionSlot[] = [];
        for (const id of preferences?.order ?? []) {
          if (id === null) {
            items.push(null);
          } else {
            const event = remaining.get(id);
            if (event) items.push(event);
            remaining.delete(id);
          }
        }
        items.push(...remaining.values());
        actionList = { server: server.id, items, preferences };
        return items;
      });
    },

    saveActionPreferences(original: readonly DssActionSlot[], items: readonly DssActionSlot[]) {
      return enqueue(async () => {
        if (actionList?.items !== original) {
          throw new Error('The action list changed before your preferences could be saved.');
        }
        const eventIds = new Set(original.map((item) => item?.id));
        const preferences = {
          order: [
            ...items.map((item) => item?.id ?? null),
            ...(actionList.preferences?.order ?? []).filter((id) => id !== null && !eventIds.has(id))
          ],
          hidden: [
            ...items.filter((item): item is DssAction => item?.hidden === true).map(({ id }) => id),
            ...(actionList.preferences?.hidden ?? []).filter((id) => !eventIds.has(id))
          ]
        };
        await dependencies.storeActionPreferences(actionList.server, preferences);
        actionList = { ...actionList, items, preferences };
        return items;
      });
    },

    raiseAction(id: string) {
      return enqueue(async () => {
        if (!actionList?.items.some((action) => action?.id === id && !action.hidden && !action.disabled)) {
          const error = new HttpError('This action is unavailable. Reopen Actions to refresh the list.');
          dependencies.showHttpError(error.message);
          throw error;
        }

        const server = await registeredServer(await dependencies.loadSettings());
        const token = await loginApplication(server);
        const parameter = encodeURIComponent(`id=${id}`);
        const url = `${server.origin}/json/event/raise?name=highlevelevent&parameter=${parameter}&token=${encodeURIComponent(token)}`;
        await requestJson(
          () => dependencies.requestRaiseEvent(url, server.fingerprint),
          (response) => {
            if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
              throw new HttpError('The DSS did not confirm the action.');
            }
          },
          { sensitiveValues: [token], rejectionMessage: 'The DSS rejected the action.' }
        );
      });
    },

    getCachedRoomDetails(id: number) {
      return roomDetails.get(id);
    },

    loadRoomDetails(id: number) {
      return enqueue(async () => {
        const server = await registeredServer(await dependencies.loadSettings());
        const details = await requestApartmentStructure(server, (response) => readRoomDetails(response, id));
        if (!details) {
          roomDetails.delete(id);
          return undefined;
        }
        const preferred = await dependencies.loadDeviceOrder(server.id, id).catch(() => []);
        const ordered = { ...details, devices: orderDevices(details.devices, preferred) };
        roomDetails.set(id, ordered);
        return ordered;
      });
    },

    saveDeviceOrder(room: DssRoomDetails, order: readonly string[]) {
      return enqueue(async () => {
        if (roomDetails.get(room.id) !== room) {
          throw new Error('The device list changed before the new order could be saved.');
        }
        const server = await registeredServer(await dependencies.loadSettings());
        const ordered = { ...room, devices: orderDevices(room.devices, order) };
        await dependencies.storeDeviceOrder(server.id, room.id, order);
        roomDetails.set(room.id, ordered);
        return ordered;
      });
    },

    callDeviceScene(roomId: number, dsuid: string, sceneNumber: 5 | 0 | 15) {
      return enqueue(async () => {
        if (!dsuid || !roomDetails.get(roomId)?.devices.some((device) => device.dsuid === dsuid)) {
          const error = new HttpError('This device is no longer available. Reopen the room to refresh its devices.');
          dependencies.showHttpError(error.message);
          throw error;
        }

        const server = await registeredServer(await dependencies.loadSettings());
        const token = await loginApplication(server);
        const query = `dsuid=${encodeURIComponent(dsuid)}&sceneNumber=${sceneNumber}&force=true&token=${encodeURIComponent(token)}`;
        const url = `${server.origin}/json/device/callScene?${query}`;
        await requestJson(
          () => dependencies.requestDeviceScene(url, server.fingerprint),
          (response) => {
            if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
              throw new HttpError('The DSS did not confirm the device command.');
            }
          },
          { sensitiveValues: [token], rejectionMessage: 'The DSS rejected the device command.' }
        );
      });
    },

    saveRoomOrder(originalRooms: readonly DssRoom[], order: readonly number[]) {
      return enqueue(async () => {
        if (!roomServer || originalRooms !== rooms) {
          throw new Error('The room list changed before the new order could be saved.');
        }
        const orderedRooms = orderRooms(rooms, order);
        await dependencies.storeRoomOrder(roomServer, order.length ? orderedRooms.map(({ id }) => id) : []);
        rooms = orderedRooms;
        return rooms;
      });
    },

    login(username: string, password: string, onProgress?: (phase: 'enable-token' | 'application-login') => void) {
      return enqueue(async () => {
        const user = username.trim();
        if (!user || !password) throw new Error('Enter your DSS username and password.');

        const settings = await dependencies.loadSettings();
        const server = await registeredServer(settings);
        const { applicationToken, fingerprint, origin } = server;
        const systemUrl = `${origin}/json/system`;

        sessionToken = undefined;
        const query = `user=${encodeURIComponent(user)}&password=${encodeURIComponent(password)}`;
        const credentialSessionToken = await requestJson(
          () => dependencies.requestLogin(`${systemUrl}/login?${query}`, fingerprint),
          (response) => readToken(response, 'token'),
          {
            sensitiveValues: [user, password],
            rejectionMessage: 'The DSS rejected the login. Check your username and password.',
            onResponse: (status, response, message) =>
              dependencies.logLoginResponse?.(status, summarizeLoginResponse(response, message))
          }
        );

        onProgress?.('enable-token');
        const enableQuery = `applicationToken=${encodeURIComponent(applicationToken)}&token=${encodeURIComponent(credentialSessionToken)}`;
        await requestJson(
          () => dependencies.requestEnableToken(`${systemUrl}/enableToken?${enableQuery}`, fingerprint),
          (response) => {
            if (!response || typeof response !== 'object' || !('ok' in response) || response.ok !== true) {
              throw new HttpError('The DSS did not confirm that the application token was enabled.');
            }
          },
          { sensitiveValues: [credentialSessionToken, applicationToken], rejectionMessage: 'The DSS could not enable the application token.' }
        );
        await dependencies.saveSettings({ ...settings, applicationTokenEnabled: true });
        onProgress?.('application-login');
        await loginApplication(server);
      });
    }
  };
}
