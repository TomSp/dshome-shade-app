import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createDssRegistration } from '../src/settings/dssRegistration.ts';

const address = '192.168.1.50';
const fingerprint = 'ab'.repeat(32);
const token = 'ab'.repeat(16);
const success = JSON.stringify({ result: { applicationToken: token }, ok: true });

function fixture({
  settings = { address }, response = success, status = 200, offered = fingerprint, accept = true
} = {}) {
  const calls = [];
  const alerts = [];
  const probes = [];
  const prompts = [];
  const skipped = [];
  let saved = settings;
  let stored;

  const registration = createDssRegistration({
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
    showHttpError: (message) => alerts.push(message),
    logRegistrationSkipped: (reason) => skipped.push(reason),
    hasToken: async (server) => stored?.server === server,
    storeToken: async (server, token) => { stored = { server, token }; },
    clearToken: async () => { stored = undefined; }
  });

  return { registration, calls, alerts, probes, prompts, skipped, saved: () => saved, stored: () => stored };
}

test('requests and stores the token for the exact application name', async () => {
  const { registration, calls, alerts, probes, prompts, saved, stored } = fixture();
  const nativeName = JSON.parse(readFileSync(new URL('../app.json', import.meta.url))).expo.name;
  assert.equal(nativeName, 'ds Home Shade');

  assert.equal(await registration.registerSaved(), true);
  assert.deepEqual(probes, [address]);
  assert.deepEqual(prompts, [{ address, fingerprint }]);
  assert.deepEqual(saved(), { address, fingerprint });
  assert.deepEqual(calls, [{
    url: 'https://192.168.1.50:8080/json/system/requestApplicationToken?applicationName=ds%20Home%20Shade',
    fingerprint
  }]);
  assert.equal(stored()?.token, token);
  assert.deepEqual(alerts, []);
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
