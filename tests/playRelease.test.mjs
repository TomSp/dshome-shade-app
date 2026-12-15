import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function releaseFixture(t, { version = '0.3.1', mockUpload = false } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'dshome-play-release-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const repo = join(tmp, 'repo');
  const bin = join(tmp, 'bin');
  const remote = join(tmp, 'remote.git');
  const key = join(tmp, 'test key.json');
  const eventsFile = join(tmp, 'release events.log');
  const argsFile = join(tmp, 'arguments.json');
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_BRANCH: 'main', GIT_REMOTE: 'origin', RELEASE_BUMP: 'patch',
    RELEASE_EDITOR: 'true', RELEASE_NOTES: 'Test release notes',
    PLAY_SERVICE_ACCOUNT_JSON: key, PLAY_TRACK: '',
    RELEASE_EVENTS_FILE: eventsFile, SUPPLY_ARGS_FILE: argsFile
  };

  mkdirSync(join(repo, 'scripts'), { recursive: true });
  mkdirSync(bin);
  copyFileSync(new URL('../scripts/release.sh', import.meta.url), join(repo, 'scripts/release.sh'));
  const uploadScript = join(repo, 'scripts/upload-play-store.sh');
  if (mockUpload) {
    writeFileSync(uploadScript, `#!/bin/sh
if [ "$1" != --check ]; then
  printf '%s\\n' play >> "$RELEASE_EVENTS_FILE"
fi
`, { mode: 0o755 });
  } else {
    copyFileSync(new URL('../scripts/upload-play-store.sh', import.meta.url), uploadScript);
  }
  writeFileSync(join(repo, '.gitignore'), 'build/\n');
  writeFileSync(join(repo, 'package.json'), `{"version":"${version}"}\n`);
  writeFileSync(join(repo, 'package-lock.json'), `{"version":"${version}","packages":{"":{"version":"${version}"}}}\n`);
  writeFileSync(join(repo, 'app.json'), `{"expo":{"version":"${version}","android":{"package":"berlin.spengler.dshome.shade.app"}}}\n`);
  writeFileSync(key, JSON.stringify({ type: 'service_account', client_email: 'fixture@example.com', private_key: 'fixture-only' }));
  writeFileSync(join(repo, 'scripts/build-release.sh'), `#!/bin/sh
set -eu
mkdir -p build/artifacts
node -p "require('./app.json').expo.version" > build/artifacts/dshome-shade-release.apk
printf 'fake aab' > build/artifacts/dshome-shade-release.aab
`, { mode: 0o755 });
  writeFileSync(join(bin, 'gh'), `#!/bin/sh
if [ "$2" = view ]; then exit 1; fi
printf '%s\n' github >> "$RELEASE_EVENTS_FILE"
`, { mode: 0o755 });
  writeFileSync(join(bin, 'fastlane'), `#!/usr/bin/env node
const fs = require('node:fs');
fs.writeFileSync(process.env.SUPPLY_ARGS_FILE, JSON.stringify(process.argv.slice(2)));
fs.appendFileSync(process.env.RELEASE_EVENTS_FILE, 'play\\n');
if (process.env.PLAY_TEST_FAILURE) {
  fs.writeSync(2, 'Google Api Error: Forbidden - The caller does not have permission\\n');
  process.exitCode = 1;
}
`, { mode: 0o755 });

  async function git(...args) {
    const { stdout } = await execFileAsync('git', args, { cwd: repo, env });
    return stdout.trim();
  }
  env.GIT_COMMITTER_NAME = env.GIT_AUTHOR_NAME = 'Release Test';
  env.GIT_COMMITTER_EMAIL = env.GIT_AUTHOR_EMAIL = 'fixture@example.com';
  await git('init', '-q', '--initial-branch=main');
  await git('init', '-q', '--bare', remote);
  await git('remote', 'add', 'origin', remote);
  await git('add', '.');
  await git('commit', '-qm', 'Initial');
  return {
    git, key, repo,
    async run(script, overrides = {}, args = []) {
      try {
        const { stderr } = await execFileAsync(`./scripts/${script}`, args, { cwd: repo, env: { ...env, ...overrides } });
        return { status: 0, stderr };
      } catch (error) {
        if (typeof error.code !== 'number') throw error;
        return { status: error.code, stderr: error.stderr };
      }
    },
    events: () => readFileSync(eventsFile, 'utf8'),
    uploadArgs: () => JSON.parse(readFileSync(argsFile, 'utf8'))
  };
}

test('uploads the signed AAB as a Google Play draft after the GitHub release', async (t) => {
  const fixture = await releaseFixture(t);
  const result = await fixture.run('release.sh');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fixture.events(), 'github\nplay\n');
  assert.match(await fixture.git('ls-remote', 'origin', 'refs/tags/v0.3.1'), /refs\/tags\/v0.3.1/);
  assert.match(await fixture.git('show', 'origin/main:app.json'), /"version": "0.3.2"/);

  const [action, ...args] = fixture.uploadArgs();
  assert.equal(action, 'supply');
  const options = {};
  for (let index = 0; index < args.length; index += 2) options[args[index]] = args[index + 1];
  assert.deepEqual(options, {
    '--json_key': fixture.key,
    '--package_name': 'berlin.spengler.dshome.shade.app',
    '--aab': join(fixture.repo, 'build/artifacts/dshome-shade-release.aab'),
    '--track': 'internal', '--release_status': 'draft',
    '--skip_upload_apk': 'true', '--skip_upload_metadata': 'true', '--skip_upload_changelogs': 'true',
    '--skip_upload_images': 'true', '--skip_upload_screenshots': 'true'
  });
});

test('releases the configured version with --patch when its tag is available', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });

  const result = await fixture.run('release.sh', {}, ['--patch']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(await fixture.git('ls-remote', 'origin', 'refs/tags/v0.4.0'), /refs\/tags\/v0.4.0$/);
  assert.equal(JSON.parse(await fixture.git('show', 'origin/main:app.json')).expo.version, '0.4.1');
});

test('releases v0.4.1 with --patch when the configured v0.4.0 is tagged', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });
  await fixture.git('tag', 'v0.4.0');

  const result = await fixture.run('release.sh', {}, ['--patch']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fixture.events(), 'github\nplay\n');
  assert.match(await fixture.git('ls-remote', 'origin', 'refs/tags/v0.4.1'), /refs\/tags\/v0.4.1$/);
  assert.equal(JSON.parse(await fixture.git('show', 'v0.4.1:app.json')).expo.version, '0.4.1');
  assert.equal(JSON.parse(await fixture.git('show', 'v0.4.1:package.json')).version, '0.4.1');
  const lock = JSON.parse(await fixture.git('show', 'v0.4.1:package-lock.json'));
  assert.equal(lock.version, '0.4.1');
  assert.equal(lock.packages[''].version, '0.4.1');
  assert.equal(JSON.parse(await fixture.git('show', 'origin/main:app.json')).expo.version, '0.4.2');
});

test('advances past a remote tag and stops if the next patch is also tagged', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });
  await fixture.git('push', 'origin', 'HEAD:refs/tags/v0.4.0');
  await fixture.git('tag', 'v0.4.1');

  const result = await fixture.run('release.sh', {}, ['--patch']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Tag already exists locally: v0\.4\.1/);
  assert.equal(JSON.parse(await fixture.git('show', 'HEAD:app.json')).expo.version, '0.4.0');
  assert.equal(await fixture.git('status', '--porcelain'), '');
  assert.equal(await fixture.git('ls-remote', 'origin', 'refs/heads/main'), '');
});

test('builds and tags v0.5.0 with --minor, then pushes 0.5.1', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });
  await fixture.git('tag', 'v0.4.0');

  const result = await fixture.run('release.sh', {}, ['--minor']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(fixture.repo, 'build/artifacts/dshome-shade-release.apk'), 'utf8').trim(), '0.5.0');
  assert.match(await fixture.git('ls-remote', 'origin', 'refs/tags/v0.5.0'), /refs\/tags\/v0.5.0$/);
  assert.equal(JSON.parse(await fixture.git('show', 'v0.5.0:app.json')).expo.version, '0.5.0');
  assert.equal(JSON.parse(await fixture.git('show', 'origin/main:app.json')).expo.version, '0.5.1');
  assert.equal(fixture.events(), 'github\nplay\n');
});

test('stops --minor before changing files when v0.5.0 already exists', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });
  await fixture.git('push', 'origin', 'HEAD:refs/tags/v0.5.0');
  const originalHead = await fixture.git('rev-parse', 'HEAD');

  const result = await fixture.run('release.sh', {}, ['--minor']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Tag already exists on origin: v0\.5\.0/);
  assert.equal(await fixture.git('rev-parse', 'HEAD'), originalHead);
  assert.equal(await fixture.git('status', '--porcelain'), '');
  assert.equal(await fixture.git('ls-remote', 'origin', 'refs/heads/main'), '');
});

test('builds and tags v3.0.0 from 2.4.7 with --major, then pushes 3.0.1', async (t) => {
  const fixture = await releaseFixture(t, { version: '2.4.7', mockUpload: true });

  const result = await fixture.run('release.sh', {}, ['--major']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(fixture.repo, 'build/artifacts/dshome-shade-release.apk'), 'utf8').trim(), '3.0.0');
  assert.match(await fixture.git('ls-remote', 'origin', 'refs/tags/v3.0.0'), /refs\/tags\/v3\.0\.0$/);
  assert.equal(JSON.parse(await fixture.git('show', 'v3.0.0:app.json')).expo.version, '3.0.0');
  assert.equal(JSON.parse(await fixture.git('show', 'v3.0.0:package.json')).version, '3.0.0');
  const lock = JSON.parse(await fixture.git('show', 'v3.0.0:package-lock.json'));
  assert.equal(lock.version, '3.0.0');
  assert.equal(lock.packages[''].version, '3.0.0');
  assert.equal(JSON.parse(await fixture.git('show', 'origin/main:app.json')).expo.version, '3.0.1');
  assert.equal(fixture.events(), 'github\nplay\n');
});

test('stops --major before changing files when v1.0.0 already exists', async (t) => {
  const fixture = await releaseFixture(t, { version: '0.4.0', mockUpload: true });
  await fixture.git('push', 'origin', 'HEAD:refs/tags/v1.0.0');
  const originalHead = await fixture.git('rev-parse', 'HEAD');

  const result = await fixture.run('release.sh', {}, ['--major']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Tag already exists on origin: v1\.0\.0/);
  assert.equal(await fixture.git('rev-parse', 'HEAD'), originalHead);
  assert.equal(await fixture.git('status', '--porcelain'), '');
  assert.equal(await fixture.git('ls-remote', 'origin', 'refs/heads/main'), '');
});

test('reports Google Play failures and retries the existing bundle without another GitHub release', async (t) => {
  const fixture = await releaseFixture(t);
  const result = await fixture.run('release.sh', { PLAY_TEST_FAILURE: '1' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /caller does not have permission/);
  assert.match(result.stderr, /retry only the upload/);
  assert.match(await fixture.git('show', 'origin/main:app.json'), /"version": "0.3.2"/);

  const retry = await fixture.run('upload-play-store.sh', { PLAY_TRACK: 'beta' });
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(fixture.events(), 'github\nplay\nplay\n');
  const args = fixture.uploadArgs();
  assert.equal(args[args.indexOf('--track') + 1], 'beta');
});

test('rejects missing service-account credentials before creating a release', async (t) => {
  const fixture = await releaseFixture(t);
  const result = await fixture.run('release.sh', { PLAY_SERVICE_ACCOUNT_JSON: '' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PLAY_SERVICE_ACCOUNT_JSON/);
  assert.equal(await fixture.git('tag', '--list'), '');
  assert.equal(await fixture.git('ls-remote', 'origin'), '');
});
