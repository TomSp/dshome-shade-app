import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const script = fileURLToPath(new URL('../scripts/deleteToken.sh', import.meta.url));

function runScript({ loginOk = true, removeOk = true, token = 'abcd1234' } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'dss-delete-token-'));
  const callsFile = join(directory, 'calls');
  try {
    writeFileSync(callsFile, '');
    writeFileSync(join(directory, 'curl'), `#!/bin/sh
IFS= read -r config
printf '%s\\n' "$config" >> "$DSS_TEST_CALLS"
case "$config" in
  *'/json/system/login?'*) printf '%s\\n' "$DSS_TEST_LOGIN" ;;
  *'/json/property/remove?'*) printf '%s\\n' "$DSS_TEST_REMOVE" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 });
    const output = spawnSync(script, ['dss.example'], {
      env: {
        ...process.env,
        PATH: directory + ':' + process.env.PATH,
        DSS_TEST_CALLS: callsFile,
        DSS_TEST_LOGIN: loginOk ? '{"ok":true,"result":{"token":"synthetic-session"}}' : '{"ok":false,"message":"not logged in"}',
        DSS_TEST_REMOVE: removeOk ? '{"ok":true}' : '{"ok":false,"message":"property not found"}'
      },
      input: `${token}\nexample-user\nsynthetic&password\n`,
      encoding: 'utf8'
    });
    return { ...output, calls: readFileSync(callsFile, 'utf8').trim().split('\n').filter(Boolean) };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('removes the pending application token supplied at runtime', () => {
  const result = runScript({ token: 'fedc9876' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls, [
    'url = "https://dss.example:8080/json/system/login?user=example-user&password=synthetic%26password"',
    'url = "https://dss.example:8080/json/property/remove?path=%2Fsystem%2Fsecurity%2FapplicationTokens%2Fpending%2Ffedc9876&token=synthetic-session"'
  ]);
  assert.equal(result.stdout, 'Pending application token removed.\n');
  assert.doesNotMatch(result.stdout + result.stderr, /fedc9876|synthetic/);
});

test('stops before deletion if DSS login is rejected', () => {
  const result = runScript({ loginOk: false });
  assert.equal(result.status, 1);
  assert.equal(result.calls.length, 1);
  assert.match(result.stderr, /DSS login failed/);
});

test('reports failure if the DSS rejects the removal', () => {
  const result = runScript({ removeOk: false });
  assert.equal(result.status, 1);
  assert.equal(result.calls.length, 2);
  assert.match(result.stderr, /did not remove the pending application token/);
});

test('rejects a token that could change the requested property path', () => {
  const result = runScript({ token: '../abcd1234' });
  assert.equal(result.status, 1);
  assert.deepEqual(result.calls, []);
  assert.match(result.stderr, /hexadecimal application token/);
});
