import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createDssRegistration } from '../src/settings/dssRegistration.ts';

const address = '192.168.1.50';
const fingerprint = 'ab'.repeat(32);
const token = 'ab'.repeat(16);
const success = JSON.stringify({ result: { applicationToken: token }, ok: true });
const sessionToken = 'cd'.repeat(16);
const loginSuccess = JSON.stringify({ result: { token: sessionToken }, ok: true });
const applicationSessionToken = 'ef'.repeat(16);
const applicationLoginSuccess = JSON.stringify({ result: { token: applicationSessionToken }, ok: true });
const structureSuccess = JSON.stringify({
  result: {
    apartment: {
      clusters: [],
      zones: [
        { id: 0, name: '', isPresent: false, floorId: -1 },
        { id: 4, name: 'Living room', isPresent: true, floorId: 1 },
        { id: 5, name: 'Unused room', isPresent: false, floorId: 1 },
        { id: 8, name: '', isPresent: true, floorId: 2 },
        { id: 9, name: 'Office', isPresent: true, floorId: 2 }
      ]
    }
  },
  ok: true
});

function fixture({
  settings = { address }, response = success, status = 200, offered = fingerprint, accept = true,
  loginBody = loginSuccess, loginStatus = 200, enableBody = '{"ok":true}',
  applicationLoginBody = applicationLoginSuccess, storedApplicationToken,
  structureBody = structureSuccess, deviceModel = ' Pixel 8+ ', roomOrders = new Map(),
  deviceSceneBody = '{"ok":true}', deviceSceneStatus = 200, deviceOrders = new Map(),
  eventsBody = '{"ok":true,"result":{"events":[]}}', actionPreferences = new Map(),
  raiseEventBody = '{"ok":true}'
} = {}) {
  const calls = [];
  const loginCalls = [];
  const loginLogs = [];
  const enableCalls = [];
  const applicationLoginCalls = [];
  const structureCalls = [];
  const deviceSceneCalls = [];
  const eventCalls = [];
  const raiseEventCalls = [];
  const alerts = [];
  const probes = [];
  const prompts = [];
  const skipped = [];
  let saved = settings;
  let stored = storedApplicationToken
    ? { server: JSON.stringify([settings.address, settings.fingerprint]), token: storedApplicationToken }
    : undefined;

  const registration = createDssRegistration({
    deviceModel,
    loadSettings: async () => saved,
    saveSettings: async (settings) => { saved = settings; },
    probeCertificate: async (address) => {
      probes.push(address);
      if (offered instanceof Error) throw offered;
      return offered;
    },
    confirmCertificate: async (address, fingerprint) => {
      prompts.push({ address, fingerprint });
      return accept;
    },
    requestToken: async (url, fingerprint) => {
      assert.equal(saved.fingerprint, fingerprint, 'the accepted fingerprint is saved before HTTP');
      calls.push({ url, fingerprint });
      if (response instanceof Error) throw response;
      return { status, body: response };
    },
    requestLogin: async (url, fingerprint) => {
      loginCalls.push({ url, fingerprint });
      return { status: loginStatus, body: loginBody };
    },
    logLoginResponse: (status, summary) => loginLogs.push({ status, summary }),
    requestEnableToken: async (url, fingerprint) => {
      enableCalls.push({ url, fingerprint });
      return { status: 200, body: await enableBody };
    },
    requestApplicationLogin: async (url, fingerprint) => {
      applicationLoginCalls.push({ url, fingerprint });
      return {
        status: 200,
        body: typeof applicationLoginBody === 'function' ? applicationLoginBody() : applicationLoginBody
      };
    },
    requestApartmentStructure: async (url, fingerprint) => {
      assert.ok(applicationLoginCalls.length > structureCalls.length);
      structureCalls.push({ url, fingerprint });
      return { status: 200, body: typeof structureBody === 'function' ? structureBody() : structureBody };
    },
    requestDeviceScene: async (url, fingerprint) => {
      deviceSceneCalls.push({ url, fingerprint });
      return { status: deviceSceneStatus, body: deviceSceneBody };
    },
    requestEvents: async (url, fingerprint) => {
      assert.ok(applicationLoginCalls.length > eventCalls.length);
      eventCalls.push({ url, fingerprint });
      return { status: 200, body: typeof eventsBody === 'function' ? eventsBody() : eventsBody };
    },
    requestRaiseEvent: async (url, fingerprint) => {
      raiseEventCalls.push({ url, fingerprint });
      return { status: 200, body: raiseEventBody };
    },
    loadRoomOrder: async (server) => roomOrders.get(server) ?? [],
    storeRoomOrder: async (server, order) => { roomOrders.set(server, order); },
    loadDeviceOrder: async (server, roomId) => deviceOrders.get(`${server}.${roomId}`) ?? [],
    storeDeviceOrder: async (server, roomId, order) => { deviceOrders.set(`${server}.${roomId}`, order); },
    loadActionPreferences: async (server) => actionPreferences.get(server),
    storeActionPreferences: async (server, preferences) => { actionPreferences.set(server, preferences); },
    showHttpError: (message) => alerts.push(message),
    logRegistrationSkipped: (reason) => skipped.push(reason),
    hasToken: async (server) => stored?.server === server,
    getApplicationToken: async (server) => stored?.server === server ? stored.token : null,
    storeToken: async (server, token) => { stored = { server, token }; },
    clearToken: async () => { stored = undefined; }
  });

  return {
    registration, calls, loginCalls, loginLogs, enableCalls, applicationLoginCalls, structureCalls, deviceSceneCalls,
    eventCalls, raiseEventCalls,
    alerts, probes, prompts, skipped, saved: () => saved, stored: () => stored
  };
}

test('loads apartment structure using a fresh application session and caches only present room IDs and names', async () => {
  const { registration, structureCalls } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token
  });
  const expected = [
    { id: 4, name: 'Living room' },
    { id: 9, name: 'Office' },
    { id: 8, name: '' }
  ];

  assert.deepEqual(await registration.loadRooms(), expected);
  assert.deepEqual(structureCalls, [{
    url: `https://192.168.1.50:8080/json/apartment/getStructure?token=${applicationSessionToken}`,
    fingerprint
  }]);
  assert.deepEqual(registration.getCachedRooms(), expected);
});

test('queries events using a fresh application session and preserves their names and disabled states', async () => {
  const expected = [
    { id: '1484640238', name: 'set-Frost', disabled: false },
    { id: '1484640240', name: 'Clear frost mode', disabled: true }
  ];
  const { registration, eventCalls, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    eventsBody: JSON.stringify({ result: { events: [...expected, { id: '1484640241', name: 'Unknown state' }] }, ok: true })
  });

  assert.deepEqual(await registration.loadEvents(), expected.map((event) => ({ ...event, hidden: false })));
  assert.equal(eventCalls.length, 1);
  assert.equal(eventCalls[0].fingerprint, fingerprint);
  const url = new URL(eventCalls[0].url);
  assert.equal(url.origin, `https://${address}:8080`);
  assert.equal(url.pathname, '/json/property/query');
  assert.deepEqual([...url.searchParams], [
    ['query', '/usr/events/*(id,name,disabled)'], ['token', applicationSessionToken]
  ]);
  assert.deepEqual(alerts, []);
});

const frostEvent = { id: '1484640238', name: 'set-Frost', disabled: false };
const disabledEvent = { id: '1484640240', name: 'Clear frost mode', disabled: true };

function raiseActionFixture(options) {
  return fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    eventsBody: JSON.stringify({ ok: true, result: { events: [frostEvent, disabledEvent] } }),
    ...options
  });
}

test('raises the selected action with an encoded parameter and a fresh application-session token', async () => {
  let loginCount = 0;
  const { registration, raiseEventCalls, alerts } = raiseActionFixture({
    applicationLoginBody: () => JSON.stringify({ ok: true, result: { token: `session+${++loginCount}` } })
  });

  await registration.loadEvents();
  await registration.raiseAction(frostEvent.id);

  const query = `name=highlevelevent&parameter=id%3D${frostEvent.id}&token=session%2B2`;
  assert.deepEqual(raiseEventCalls, [{ url: `https://${address}:8080/json/event/raise?${query}`, fingerprint }]);
  assert.deepEqual(alerts, []);
});

test('shows a rejected action through the shared error popup', async () => {
  const { registration, alerts } = raiseActionFixture({
    raiseEventBody: '{"ok":false,"message":"not logged in"}'
  });
  await registration.loadEvents();

  await assert.rejects(registration.raiseAction(frostEvent.id), /not logged in/);
  assert.deepEqual(alerts, ['not logged in']);
});

test('does not send requests for hidden or disabled actions', async () => {
  const { registration, applicationLoginCalls, raiseEventCalls } = raiseActionFixture();
  const actions = await registration.loadEvents();
  await registration.saveActionPreferences(actions, [{ ...actions[0], hidden: true }, actions[1]]);

  await assert.rejects(registration.raiseAction(frostEvent.id), /unavailable/);
  await assert.rejects(registration.raiseAction(disabledEvent.id), /unavailable/);
  assert.equal(applicationLoginCalls.length, 1);
  assert.deepEqual(raiseEventCalls, []);
});

test('stores action order and visibility for its DSS, including actions temporarily absent', async () => {
  const frost = { id: '1484640238', name: 'Frost', disabled: false };
  const shade = { id: '1484640240', name: 'Shade', disabled: true };
  const entry = { id: '1484640242', name: 'Entry', disabled: false };
  let events = [frost, shade];
  const options = {
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    actionPreferences: new Map(),
    eventsBody: () => JSON.stringify({ ok: true, result: { events } })
  };
  const { registration } = fixture(options);
  const original = await registration.loadEvents();
  await registration.saveActionPreferences(original, [original[1], { ...original[0], hidden: true }]);

  events = [entry, shade];
  const restarted = fixture(options).registration;
  const current = await restarted.loadEvents();
  assert.deepEqual(current.map(({ id }) => id), [shade.id, entry.id]);
  await restarted.saveActionPreferences(current, [...current].reverse());

  events = [frost, shade, entry];
  const restored = await restarted.loadEvents();
  assert.deepEqual(restored, [
    { ...entry, hidden: false }, { ...shade, hidden: false }, { ...frost, hidden: true }
  ]);
  await assert.rejects(restarted.saveActionPreferences(current, current), /action list changed/);
  const anotherServer = fixture({ ...options, settings: { ...options.settings, address: '192.168.1.51' } }).registration;
  assert.deepEqual(await anotherServer.loadEvents(), events.map((event) => ({ ...event, hidden: false })));

  await restarted.saveActionPreferences(restored, restored.map((action) => ({ ...action, hidden: false })));
  assert.deepEqual(await fixture(options).registration.loadEvents(), restored.map((action) => ({ ...action, hidden: false })));
});

test('restores explicit empty action slots after restart and removes deleted slots', async () => {
  const first = { id: '1484640238', name: 'Frost', disabled: false };
  const second = { id: '1484640240', name: 'Shade', disabled: false };
  const third = { id: '1484640242', name: 'Entry', disabled: false };
  let events = [first, second];
  const options = {
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    actionPreferences: new Map(),
    eventsBody: () => JSON.stringify({ ok: true, result: { events } })
  };
  const { registration } = fixture(options);
  const original = await registration.loadEvents();
  const [a, b] = original;
  const layout = [null, b, { ...a, hidden: true }, null];
  await registration.saveActionPreferences(original, layout);

  events = [third, first, second];
  const restarted = fixture(options).registration;
  const restored = await restarted.loadEvents();
  assert.deepEqual(restored, [...layout, { ...third, hidden: false }]);

  const compact = restored.filter((item) => item !== null);
  await restarted.saveActionPreferences(restored, compact);
  assert.deepEqual(await fixture(options).registration.loadEvents(), compact);
});

test('shows the DSS error when the event query is rejected', async () => {
  const { registration, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    eventsBody: '{"ok":false,"message":"not logged in"}'
  });

  await assert.rejects(registration.loadEvents(), /not logged in/);
  assert.deepEqual(alerts, ['not logged in']);
});

test('requires ok true even if the DSS returns an events array', async () => {
  const { registration, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    eventsBody: '{"result":{"events":[{"id":"1484640238","name":"set-Frost","disabled":false}]}}'
  });

  await assert.rejects(registration.loadEvents(), /valid event list/);
  assert.deepEqual(alerts, ['The DSS did not return a valid event list.']);
});

test('persists a custom order for the same DSS and resets to alphabetical order', async () => {
  const options = {
    settings: { address, fingerprint, applicationTokenEnabled: true },
    storedApplicationToken: token,
    roomOrders: new Map()
  };
  const { registration } = fixture(options);
  const alphabetical = await registration.loadRooms();

  const manual = await registration.saveRoomOrder(alphabetical, [8, 4, 9]);
  assert.deepEqual(manual.map(({ id }) => id), [8, 4, 9]);
  assert.deepEqual(registration.getCachedRooms(), manual);

  const restarted = fixture(options).registration;
  assert.deepEqual(await restarted.loadRooms(), manual);

  const anotherServer = fixture({
    ...options,
    settings: { ...options.settings, address: '192.168.1.51' }
  }).registration;
  assert.deepEqual(await anotherServer.loadRooms(), alphabetical);

  assert.deepEqual(await restarted.saveRoomOrder(restarted.getCachedRooms(), []), alphabetical);
  assert.deepEqual(await fixture(options).registration.loadRooms(), alphabetical);
});

test('refreshes apartment structure and returns the selected room’s active devices alphabetically', async () => {
  let structureBody = structureSuccess;
  let applicationLoginBody = applicationLoginSuccess;
  const { registration, structureCalls } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    structureBody: () => structureBody, applicationLoginBody: () => applicationLoginBody
  });
  const rooms = await registration.loadRooms();
  const detailsSessionToken = '01'.repeat(16);
  const shadeDsuid = '3504175fe000000000000000000000000100';
  const lightDsuid = '3504175fe000000000000000000000000200';
  applicationLoginBody = JSON.stringify({ ok: true, result: { token: detailsSessionToken } });
  structureBody = JSON.stringify({
    ok: true,
    result: { apartment: { zones: [
      { id: 4, name: 'Lounge', isPresent: true, devices: [
        { name: 'Window shade', dsuid: shadeDsuid, isPresent: true, isValid: true },
        { name: 'ceiling light', dSUID: lightDsuid, isPresent: true, isValid: true },
        { name: 'Floor lamp', isPresent: true, isValid: true },
        { name: 'Disconnected shade', isPresent: false, isValid: true },
        { name: 'Invalid device', isPresent: true, isValid: false },
        { name: 'Unknown validity', isPresent: true },
        { name: 'Invalid flag type', isPresent: true, isValid: 'true' }
      ] },
      { id: 9, name: 'Office', isPresent: true, devices: [
        { name: 'Desk lamp', isPresent: true, isValid: true }
      ] }
    ] } }
  });

  const details = await registration.loadRoomDetails(4);
  assert.deepEqual(details, {
    id: 4, name: 'Lounge', devices: [
      { name: 'ceiling light', dsuid: lightDsuid },
      { name: 'Floor lamp', dsuid: undefined },
      { name: 'Window shade', dsuid: shadeDsuid }
    ]
  });
  assert.deepEqual(registration.getCachedRoomDetails(4), details);
  assert.equal(registration.getCachedRoomDetails(9), undefined);
  assert.equal(structureCalls.length, 2);
  assert.deepEqual(structureCalls[1], {
    url: `https://${address}:8080/json/apartment/getStructure?token=${detailsSessionToken}`,
    fingerprint
  });
  assert.equal(registration.getCachedRooms(), rooms);

  await registration.saveAddress('192.168.1.51');
  assert.equal(registration.getCachedRoomDetails(4), undefined);
});

test('shows a DSS error when loading room details and refreshes again on retry', async () => {
  let structureBody = structureSuccess;
  const { registration, alerts, structureCalls } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    structureBody: () => structureBody
  });

  const cached = await registration.loadRoomDetails(4);
  structureBody = '{"ok":false,"message":"not logged in"}';
  await assert.rejects(registration.loadRoomDetails(4), /not logged in/);
  assert.deepEqual(alerts, ['not logged in']);
  assert.equal(registration.getCachedRoomDetails(4), cached);

  structureBody = structureSuccess;
  const refreshed = await registration.loadRoomDetails(4);
  assert.deepEqual(refreshed, { id: 4, name: 'Living room', devices: [] });
  assert.equal(registration.getCachedRoomDetails(4), refreshed);
  assert.equal(structureCalls.length, 3);
  assert.equal(await registration.loadRoomDetails(5), undefined);
});

test('restores a custom device order for its room and DSS and can reset it', async () => {
  let includeNewDevice = false;
  const options = {
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    deviceOrders: new Map(),
    structureBody: () => {
      const devices = [
        { name: 'Window shade', dsuid: '3504175fe000000000000000000000000100', isPresent: true, isValid: true },
        { name: 'Floor lamp', isPresent: true, isValid: true }
      ];
      if (includeNewDevice) devices.push({ name: 'Ceiling light', isPresent: true, isValid: true });
      return JSON.stringify({ ok: true, result: { apartment: { zones: [
        { id: 4, name: 'Living room', isPresent: true, devices },
        { id: 9, name: 'Office', isPresent: true, devices }
      ] } } });
    }
  };
  const { registration } = fixture(options);
  const names = (room) => room.devices.map(({ name }) => name);
  const original = await registration.loadRoomDetails(4);
  const customOrder = ['dsuid:3504175fe000000000000000000000000100', 'name:Floor lamp'];
  const ordered = await registration.saveDeviceOrder(original, customOrder);
  assert.deepEqual(names(ordered), ['Window shade', 'Floor lamp']);
  assert.equal(registration.getCachedRoomDetails(4), ordered);
  assert.deepEqual(names(await registration.loadRoomDetails(9)), ['Floor lamp', 'Window shade']);

  const otherDss = fixture({ ...options, settings: { ...options.settings, address: '192.168.1.51' } }).registration;
  assert.deepEqual(names(await otherDss.loadRoomDetails(4)), ['Floor lamp', 'Window shade']);

  includeNewDevice = true;
  const restarted = fixture(options).registration;
  const restored = await restarted.loadRoomDetails(4);
  assert.deepEqual(names(restored), ['Window shade', 'Floor lamp', 'Ceiling light']);
  await assert.rejects(restarted.saveDeviceOrder(original, customOrder), /device list changed/);
  await restarted.saveDeviceOrder(restored, []);
  assert.deepEqual(names(await fixture(options).registration.loadRoomDetails(4)), ['Ceiling light', 'Floor lamp', 'Window shade']);
});

const sceneDeviceDsuid = '3504175fe000000000000000000000000100';

function deviceSceneFixture(options = {}) {
  return fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    structureBody: JSON.stringify({
      ok: true,
      result: { apartment: { zones: [{
        id: 4, name: 'Living room', isPresent: true,
        devices: [{ name: 'Window shade', dsuid: sceneDeviceDsuid, isPresent: true, isValid: true }]
      }] } }
    }),
    ...options
  });
}

test('calls the up, down, and stop scenes with force and fresh application-session tokens', async () => {
  let loginCount = 0;
  const { registration, deviceSceneCalls, alerts } = deviceSceneFixture({
    applicationLoginBody: () => JSON.stringify({ ok: true, result: { token: `session+${++loginCount}` } })
  });

  await registration.loadRoomDetails(4);
  await Promise.all([5, 0, 15].map((scene) => registration.callDeviceScene(4, sceneDeviceDsuid, scene)));

  assert.deepEqual(deviceSceneCalls, [5, 0, 15].map((scene, index) => ({
    url: `https://${address}:8080/json/device/callScene?dsuid=${sceneDeviceDsuid}&sceneNumber=${scene}&force=true&token=session%2B${index + 2}`,
    fingerprint
  })));
  assert.deepEqual(alerts, []);
});

test('shows the DSS error when a device scene is rejected', async () => {
  const { registration, alerts } = deviceSceneFixture({
    deviceSceneBody: '{"ok":false,"message":"Device not found"}'
  });
  await registration.loadRoomDetails(4);

  await assert.rejects(registration.callDeviceScene(4, sceneDeviceDsuid, 15), /Device not found/);
  assert.deepEqual(alerts, ['Device not found']);
});

test('shows the HTTP status for a failed device scene and redacts the session token', async () => {
  const { registration, alerts } = deviceSceneFixture({
    deviceSceneStatus: 403,
    deviceSceneBody: JSON.stringify({ ok: false, message: `Access denied for ${applicationSessionToken}` })
  });
  await registration.loadRoomDetails(4);

  await assert.rejects(registration.callDeviceScene(4, sceneDeviceDsuid, 0), /HTTP 403 · Access denied/);
  assert.deepEqual(alerts, ['HTTP 403 · Access denied for [redacted]']);
});

test('does not send a device scene after changing the DSS address', async () => {
  const { registration, deviceSceneCalls, applicationLoginCalls } = deviceSceneFixture();
  await registration.loadRoomDetails(4);
  await registration.saveAddress('192.168.1.51');

  await assert.rejects(registration.callDeviceScene(4, sceneDeviceDsuid, 5), /no longer available/);
  assert.deepEqual(deviceSceneCalls, []);
  assert.equal(applicationLoginCalls.length, 1);
});

test('appends new rooms in alphabetical order and skips rooms missing from the DSS response', async () => {
  const { registration } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true },
    storedApplicationToken: token,
    roomOrders: new Map([[JSON.stringify([address, fingerprint]), [9, 23, 8]]]),
    structureBody: JSON.stringify({
      ok: true,
      result: { apartment: { zones: [
        { id: 4, name: 'Living room', isPresent: true },
        { id: 8, name: '', isPresent: true },
        { id: 12, name: 'bedroom', isPresent: true },
        { id: 9, name: 'Office', isPresent: true }
      ] } }
    })
  });

  assert.deepEqual((await registration.loadRooms()).map(({ id }) => id), [9, 8, 12, 4]);
});

test('does not save a draft from a different DSS connection', async () => {
  const { registration } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token
  });
  const previousRooms = await registration.loadRooms();
  await registration.saveAddress('192.168.1.51');

  await assert.rejects(registration.saveRoomOrder(previousRooms, [8, 4, 9]), /room list changed/);
});

test('displays the DSS structure error, keeps the cached rooms, and clears them when the address changes', async () => {
  let structureBody = structureSuccess;
  const { registration, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    structureBody: () => structureBody
  });
  const cached = await registration.loadRooms();

  structureBody = '{"ok":false,"message":"not logged in"}';
  await assert.rejects(registration.loadRooms(), /not logged in/);
  assert.deepEqual(alerts, ['not logged in']);
  assert.deepEqual(registration.getCachedRooms(), cached);

  await registration.saveAddress('192.168.1.51');
  assert.deepEqual(registration.getCachedRooms(), []);
});

test('rejects apartment results with a malformed zones list', async () => {
  const { registration, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    structureBody: '{"ok":true,"result":{"apartment":{"zones":null}}}'
  });

  await assert.rejects(registration.loadRooms(), /valid room list/);
  assert.deepEqual(alerts, ['The DSS did not return a valid room list.']);
  assert.deepEqual(registration.getCachedRooms(), []);
});

test('does not request rooms when application login fails', async () => {
  const { registration, structureCalls } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    applicationLoginBody: '{"ok":false,"message":"Application token is invalid"}'
  });

  await assert.rejects(registration.loadRooms(), /Application token is invalid/);
  assert.deepEqual(structureCalls, []);
});

test('enables the stored application token and signs in with it to cache the application session', async () => {
  const { registration, loginCalls, loginLogs, enableCalls, applicationLoginCalls, alerts, stored, saved } = fixture();
  await registration.registerSaved();

  await registration.login(' example+user ', 'test&key=1 ');

  assert.deepEqual(loginCalls, [{
    url: 'https://192.168.1.50:8080/json/system/login?user=example%2Buser&password=test%26key%3D1%20',
    fingerprint
  }]);
  assert.deepEqual(enableCalls, [{
    url: `https://192.168.1.50:8080/json/system/enableToken?applicationToken=${token}&token=${sessionToken}`,
    fingerprint
  }]);
  assert.deepEqual(applicationLoginCalls, [{
    url: `https://192.168.1.50:8080/json/system/loginApplication?loginToken=${token}`,
    fingerprint
  }]);
  assert.equal(saved().applicationTokenEnabled, true);
  assert.equal(registration.getSessionToken(), applicationSessionToken);
  assert.deepEqual(loginLogs, [{ status: 200, summary: '{"ok":true,"result":{"token":"[redacted]"}}' }]);
  assert.equal(registration.isSignedIn(), true);
  assert.equal(stored()?.token, token);
  assert.deepEqual(alerts, []);

  await registration.saveAddress('192.168.1.51');
  assert.equal(registration.getSessionToken(), undefined);
  assert.equal(registration.isSignedIn(), false);
});

test('does not complete sign-in while enableToken is still pending', async () => {
  let respond;
  const enableBody = new Promise((resolve) => { respond = resolve; });
  const { registration, enableCalls, applicationLoginCalls } = fixture({ enableBody });
  await registration.registerSaved();

  const signIn = registration.login('example-user', 'synthetic-password');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(enableCalls.length, 1);
  assert.deepEqual(applicationLoginCalls, []);
  assert.equal(registration.getSessionToken(), undefined);
  assert.equal(registration.isSignedIn(), false);

  respond('{"ok":true}');
  await signIn;
  assert.equal(registration.isSignedIn(), true);
});

test('shows the enableToken error and leaves sign-in incomplete when DSS says not logged in', async () => {
  const { registration, alerts, stored, applicationLoginCalls } = fixture({
    enableBody: '{"ok":false,"message":"not logged in"}'
  });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /not logged in/);
  assert.deepEqual(alerts, ['not logged in']);
  assert.equal(registration.isSignedIn(), false);
  assert.equal(registration.getSessionToken(), undefined);
  assert.deepEqual(applicationLoginCalls, []);
  assert.equal(stored()?.token, token);
});

test('restores a saved application session without credentials and can obtain a fresh token for a functional request', async () => {
  const encodedApplicationToken = 'application+token=&';
  const { registration, applicationLoginCalls, loginCalls, enableCalls } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true },
    storedApplicationToken: encodedApplicationToken
  });

  assert.equal(await registration.restoreApplicationSession(), true);
  assert.equal(registration.getSessionToken(), applicationSessionToken);
  assert.equal(await registration.getApplicationSessionToken(), applicationSessionToken);
  assert.equal(applicationLoginCalls.length, 2);
  assert.equal(applicationLoginCalls[0].url, 'https://192.168.1.50:8080/json/system/loginApplication?loginToken=application%2Btoken%3D%26');
  assert.deepEqual(loginCalls, []);
  assert.deepEqual(enableCalls, []);
});

test('tries a token saved by an older build before asking for credentials', async () => {
  const { registration, loginCalls, applicationLoginCalls, saved } = fixture({
    settings: { address, fingerprint }, storedApplicationToken: token
  });

  assert.equal(await registration.restoreApplicationSession(), true);
  assert.equal(saved().applicationTokenEnabled, true);
  assert.equal(applicationLoginCalls.length, 1);
  assert.deepEqual(loginCalls, []);
});

test('does not attempt passwordless login for a newly issued token awaiting enablement', async () => {
  const { registration, applicationLoginCalls } = fixture();
  await registration.registerSaved();

  assert.equal(await registration.restoreApplicationSession(), false);
  assert.deepEqual(applicationLoginCalls, []);
});

test('shows an application login failure and allows retry with the stored application token', async () => {
  let reply = '{"ok":false,"message":"Application token is invalid"}';
  const { registration, alerts, loginCalls, enableCalls, saved } = fixture({ applicationLoginBody: () => reply });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /Application token is invalid/);
  assert.deepEqual(alerts, ['Application token is invalid']);
  assert.equal(registration.getSessionToken(), undefined);
  assert.equal(registration.isSignedIn(), false);
  assert.equal(saved().applicationTokenEnabled, true);

  reply = applicationLoginSuccess;
  assert.equal(await registration.getApplicationSessionToken(), applicationSessionToken);
  assert.equal(loginCalls.length, 1);
  assert.equal(enableCalls.length, 1);
});

test('requires a valid result.token from loginApplication even when ok is true', async () => {
  const { registration, alerts } = fixture({
    settings: { address, fingerprint, applicationTokenEnabled: true }, storedApplicationToken: token,
    applicationLoginBody: '{"ok":true,"result":{"token":""}}'
  });

  await assert.rejects(registration.restoreApplicationSession(), /valid session token/);
  assert.equal(registration.isSignedIn(), false);
  assert.deepEqual(alerts, ['The DSS did not return a valid session token.']);
});

test('requires a boolean ok response from enableToken and redacts echoed tokens', async () => {
  const enableBody = JSON.stringify({ ok: 'true', message: `Invalid access ${token} ${sessionToken}` });
  const { registration, alerts } = fixture({ enableBody });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /Invalid access/);
  assert.deepEqual(alerts, ['Invalid access [redacted] [redacted]']);
  assert.equal(registration.isSignedIn(), false);
});

test('reports rejected credentials without showing echoed secrets or caching a token', async () => {
  const examplePassword = 'synthetic-password';
  const { registration, alerts, enableCalls, loginLogs } = fixture({
    loginBody: JSON.stringify({ ok: false, message: `Invalid credentials: ${examplePassword}` })
  });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', examplePassword), /Invalid credentials/);
  assert.equal(registration.getSessionToken(), undefined);
  assert.deepEqual(alerts, ['Invalid credentials: [redacted]']);
  assert.deepEqual(loginLogs, [{ status: 200, summary: '{"ok":false,"message":"Invalid credentials: [redacted]"}' }]);
  assert.deepEqual(enableCalls, []);
});

test('omits extra native login response fields and redacts any session token echoed in its message', async () => {
  const loginBody = JSON.stringify({
    ok: true, result: { token: sessionToken, extra: 'internal detail' }, message: `Session ${sessionToken}`
  });
  const { registration, loginLogs } = fixture({ loginBody });
  await registration.registerSaved();

  await registration.login('example-user', 'synthetic-password');

  assert.deepEqual(loginLogs, [{
    status: 200,
    summary: '{"ok":true,"result":{"token":"[redacted]"},"message":"Session [redacted]"}'
  }]);
});

test('reports the HTTP status and DSS error when login fails', async () => {
  const { registration, alerts } = fixture({
    loginStatus: 401,
    loginBody: JSON.stringify({ error: 'Authentication required' })
  });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /HTTP 401/);
  assert.equal(registration.getSessionToken(), undefined);
  assert.deepEqual(alerts, ['HTTP 401 · Authentication required']);
});

test('requires a valid session token even when the DSS reports ok', async () => {
  const { registration, alerts } = fixture({ loginBody: '{"ok":true,"result":{"token":""}}' });
  await registration.registerSaved();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /valid session token/);
  assert.equal(registration.getSessionToken(), undefined);
  assert.deepEqual(alerts, ['The DSS did not return a valid session token.']);
});

test('does not send credentials before DSS registration', async () => {
  const { registration, loginCalls } = fixture();

  await assert.rejects(registration.login('example-user', 'synthetic-password'), /must be registered/);
  assert.deepEqual(loginCalls, []);
});

test('prefixes the DSS application name with the encoded Android model and stores the token', async () => {
  const { registration, calls, alerts, probes, prompts, saved, stored } = fixture();
  const nativeName = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).expo.name;
  assert.equal(nativeName, 'ds Home Shade');

  assert.equal(await registration.registerSaved(), true);
  assert.deepEqual(probes, [address]);
  assert.deepEqual(prompts, [{ address, fingerprint }]);
  assert.deepEqual(saved(), { address, fingerprint, applicationTokenEnabled: false });
  assert.deepEqual(calls, [{
    url: 'https://192.168.1.50:8080/json/system/requestApplicationToken?applicationName=Pixel%208%2B%3A%20ds%20Home%20Shade',
    fingerprint
  }]);
  assert.equal(stored()?.token, token);
  assert.deepEqual(alerts, []);
});

test('uses the base application name when Android reports no known model', async () => {
  const { registration, calls } = fixture({ deviceModel: ' unknown ' });

  assert.equal(await registration.registerSaved(), true);
  assert.equal(new URL(calls[0].url).searchParams.get('applicationName'), 'ds Home Shade');
});

test('declining prevents HTTP requests and remembers the decision for the saved address', async () => {
  const { registration, calls, alerts, probes, prompts, skipped, saved, stored } = fixture({ accept: false });

  assert.equal(await registration.registerSaved(), false);
  await registration.saveAddress(address);
  assert.equal(await registration.registerSaved(), false);
  assert.deepEqual(probes, [address]);
  assert.deepEqual(prompts, [{ address, fingerprint }]);
  assert.deepEqual(calls, []);
  assert.deepEqual(alerts, []);
  assert.deepEqual(skipped, ['certificate-declined']);
  assert.deepEqual(saved(), { address, certificateDeclined: true });
  assert.equal(stored(), undefined);
});

test('waits for the certificate prompt before making an HTTP request', async () => {
  let reply;
  const decision = new Promise((resolve) => { reply = resolve; });
  const { registration, calls, prompts } = fixture({ accept: decision });
  const result = registration.registerSaved();
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(prompts, [{ address, fingerprint }]);
  assert.deepEqual(calls, []);
  reply(true);
  assert.equal(await result, true);
});

test('reports discovery failures without prompting or sending an HTTP request', async () => {
  const offered = Object.assign(new Error('Timed out'), { code: 'ERR_DSS_TIMEOUT' });
  const { registration, calls, prompts, alerts, saved } = fixture({ offered });

  await assert.rejects(registration.registerSaved(), /Timed out/);
  assert.deepEqual(calls, []);
  assert.deepEqual(prompts, []);
  assert.match(alerts[0], /timed out/);
  assert.deepEqual(saved(), { address });
});

test('rejects invalid fingerprints without asking the user to approve them', async () => {
  const { registration, calls, prompts, alerts, saved } = fixture({ offered: 'a'.repeat(63) + '\n' });

  await assert.rejects(registration.registerSaved(), /did not present a valid certificate fingerprint/);
  assert.deepEqual(calls, []);
  assert.deepEqual(prompts, []);
  assert.match(alerts[0], /did not present a valid certificate fingerprint/);
  assert.deepEqual(saved(), { address });
});

test('skips registration without a saved address', async () => {
  const { registration, calls, skipped, stored } = fixture({ settings: { address: '' } });

  assert.equal(await registration.registerSaved(), false);
  assert.equal(calls.length, 0);
  assert.deepEqual(skipped, ['no-address']);
  assert.equal(stored(), undefined);
});

test('rejects invalid addresses before calling the network', async () => {
  const { registration, calls } = fixture({ settings: { address: '192.168.1.50:443' } });

  await assert.rejects(registration.registerSaved(), /Invalid DSS settings/);
  assert.equal(calls.length, 0);
});

for (const [label, response] of [
  ['server rejection even if a token is present', JSON.stringify({ ok: false, result: { applicationToken: token } })],
  ['missing token', '{"ok":true,"result":{}}'],
  ['invalid token', '{"ok":true,"result":{"applicationToken":" "}}'],
  ['wrong token type', '{"ok":true,"result":{"applicationToken":42}}'],
  ['malformed JSON', '<html>Unavailable</html>'],
  ['transport failure', Object.assign(new Error('Certificate mismatch'), { code: 'ERR_DSS_TLS' })]
]) {
  test(`does not store a token after ${label}`, async () => {
    const { registration, alerts, stored } = fixture({ response });

    await assert.rejects(registration.registerSaved());
    assert.equal(stored(), undefined);
    assert.equal(alerts.length, 1);
  });
}

test('shows both the HTTP status and the server error message', async () => {
  const { registration, alerts } = fixture({
    status: 403,
    response: JSON.stringify({ error: { message: 'Registration is disabled' } })
  });

  await assert.rejects(registration.registerSaved(), /HTTP 403/);
  assert.deepEqual(alerts, ['HTTP 403 · Registration is disabled']);
});

test('preserves the HTTP status when the server does not return a JSON error', async () => {
  const { registration, alerts } = fixture({ status: 503, response: '<html>Unavailable</html>' });

  await assert.rejects(registration.registerSaved(), /HTTP 503/);
  assert.deepEqual(alerts, ['HTTP 503']);
});

test('shows a DSS error message returned with HTTP 200 and redacts labeled credentials', async () => {
  const { registration, alerts } = fixture({
    response: JSON.stringify({ ok: false, message: `Registration denied. "applicationToken":"${token}"` })
  });

  await assert.rejects(registration.registerSaved(), /Registration denied/);
  assert.deepEqual(alerts, ['Registration denied. applicationToken=[redacted]']);
});

test('shows TLS guidance without displaying raw transport error details', async () => {
  const { registration, alerts } = fixture({
    response: Object.assign(new Error(`Certificate mismatch: ${token}`), { code: 'ERR_DSS_TLS' })
  });

  await assert.rejects(registration.registerSaved());
  assert.match(alerts[0], /may have changed or expired/);
  assert.ok(!alerts[0].includes(token));
});

test('reuses the stored token and deduplicates overlapping registration requests', async () => {
  const { registration, calls, probes, prompts, skipped } = fixture();

  assert.deepEqual(await Promise.all([registration.registerSaved(), registration.registerSaved()]), [true, true]);
  await registration.registerSaved();
  assert.equal(calls.length, 1);
  assert.equal(probes.length, 1);
  assert.equal(prompts.length, 1);
  assert.deepEqual(skipped, ['saved-token', 'saved-token']);
});

test('preserves an existing pin and never prompts to replace it after a TLS failure', async () => {
  const response = Object.assign(new Error('Certificate mismatch'), { code: 'ERR_DSS_TLS' });
  const { registration, calls, probes, prompts, saved, alerts } = fixture({
    settings: { address, fingerprint }, response
  });

  await registration.saveAddress(address);
  await assert.rejects(registration.registerSaved(), /Certificate mismatch/);
  assert.equal(calls[0].fingerprint, fingerprint);
  assert.deepEqual(probes, []);
  assert.deepEqual(prompts, []);
  assert.deepEqual(saved(), { address, fingerprint });
  assert.equal(alerts.length, 1);
});

test('asks for approval after an address change and removes the token when cleared', async () => {
  const { registration, prompts, saved, stored } = fixture();
  const newAddress = '192.168.1.51';
  await registration.registerSaved();

  await registration.saveAddress(newAddress);
  assert.equal(stored(), undefined);
  await registration.registerSaved();
  assert.deepEqual(prompts.map((prompt) => prompt.address), [address, newAddress]);

  await registration.saveAddress('');
  assert.deepEqual(saved(), { address: '' });
  assert.equal(stored(), undefined);
  assert.equal(await registration.registerSaved(), false);
});

test('a failed request can be retried', async () => {
  let attempts = 0;
  let stored;
  const registration = createDssRegistration({
    loadSettings: async () => ({ address, fingerprint }),
    saveSettings: async () => {},
    hasToken: async () => stored !== undefined,
    requestToken: async () => {
      if (++attempts === 1) throw new Error('DSS offline');
      return { status: 200, body: success };
    },
    showHttpError: () => {},
    storeToken: async (_server, token) => { stored = token; }
  });

  await assert.rejects(registration.registerSaved(), /DSS offline/);
  assert.equal(await registration.registerSaved(), true);
  assert.equal(stored, token);
});
