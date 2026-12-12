import { test } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const launcher = new URL('packaging/bin/librechat', root);

function run(version) {
  const dir = mkdtempSync(join(tmpdir(), 'librechat-packaging-'));
  try {
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'stat'), '#!/bin/sh\nprintf "1000\\n"\n', { mode: 0o755 });
    writeFileSync(
      join(bin, 'docker'),
      '#!/bin/sh\nprintf "%s\\n" "$BUILD_BRANCH" "$API" "$@"\n',
      { mode: 0o755 },
    );
    const release = join(dir, 'release.json');
    writeFileSync(
      release,
      JSON.stringify(
        { version, images: { API: 'example/api:test', WEB: 'example/web:test', DB: 'mongo:test' } },
        null,
        2,
      ),
    );
    const env = join(dir, '.env');
    writeFileSync(env, '');
    return spawnSync('sh', [launcher.pathname, 'up', '--no-deps', 'api'], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        BUILD_BRANCH: 'stale-inherited-value',
        LIBRECHAT_ENV_FILE: env,
        LIBRECHAT_RELEASE_FILE: release,
        LIBRECHAT_COMPOSE_FILE: join(dir, 'docker-compose.yml'),
        LIBRECHAT_COMPOSE_OVERRIDE_FILE: join(dir, 'absent.yaml'),
        LIBRECHAT_PLAYWRIGHT_ENABLED: '0',
        LIBRECHAT_UID: '1000',
        LIBRECHAT_GID: '1000',
      },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('launcher supplies the installed release version to Compose, including future releases', () => {
  for (const version of ['v0.8.11', 'v0.8.12']) {
    const result = run(version);
    assert.equal(result.status, 0, result.stderr);
    const lines = result.stdout.trim().split('\n');
    assert.equal(lines[0], version);
    assert.equal(lines[1], 'example/api:test');
    assert.deepEqual(lines.slice(-4), ['up', '-d', '--no-deps', 'api']);
  }
});

test('launcher refuses missing release version instead of silently hiding version-gated features', () => {
  const result = run(undefined);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /release value version is missing/);
  assert.equal(result.stdout, '');
});

test('packaged API passes the release tag through to the container', () => {
  const compose = readFileSync(new URL('packaging/docker-compose.yml', root), 'utf8');
  assert.match(compose, /- BUILD_BRANCH=\$\{BUILD_BRANCH:\?[^}]+\}/);
});

test('release builds embed the commit, release tag and build date without publishing during the test', () => {
  const dir = mkdtempSync(join(tmpdir(), 'librechat-build-'));
  try {
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    for (const [name, body] of Object.entries({
      git: 'printf "0123456789abcdef\\n"',
      date: 'printf "2026-12-08T10:00:00Z\\n"',
      gcloud: 'exit 0',
      docker: 'printf "<%s>\\n" "$@"',
    })) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    const result = spawnSync('sh', [new URL('docker-push.sh', root).pathname], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    assert.equal(result.status, 0, result.stderr);
    const version = readFileSync(new URL('VERSION', root), 'utf8').trim();
    assert.ok(result.stdout.includes('<--build-arg>\n<BUILD_COMMIT=0123456789abcdef>'));
    assert.ok(result.stdout.includes(`<--build-arg>\n<BUILD_BRANCH=${version}>`));
    assert.ok(result.stdout.includes('<--build-arg>\n<BUILD_DATE=2026-12-08T10:00:00Z>'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
