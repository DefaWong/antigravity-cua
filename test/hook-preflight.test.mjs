import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO, temporary } from './fixtures.mjs';

const HOOK = join(REPO, 'scripts', 'run-hook.sh');

function runHook(payload, env = {}, script = HOOK) {
  const res = spawnSync('/bin/sh', [script], {
    input: JSON.stringify(payload),
    env: { PATH: process.env.PATH ?? '/usr/bin:/bin', ...env },
    encoding: 'utf8',
    timeout: 5_000,
  });
  assert.equal(res.status, 0, `hook exited ${res.status}: ${res.stderr}`);
  return JSON.parse(res.stdout);
}

test('missing ChatGPT.app fails open silently on PreInvocation, Stop, and SessionStart', (t) => {
  const missing = join(temporary(t), 'NoSuchChatGPT.app');
  for (const hookEventName of ['PreInvocation', 'Stop', 'SessionStart']) {
    assert.deepEqual(
      runHook({ hookEventName, conversationId: 'c1' }, { ANTIGRAVITY_CUA_APP_PATH: missing }),
      {},
    );
  }
});

test('incomplete or outdated ChatGPT.app fails open silently', (t) => {
  const outdated = join(temporary(t), 'ChatGPT.app');
  mkdirSync(outdated, { recursive: true });
  for (const hookEventName of ['PreInvocation', 'Stop']) {
    assert.deepEqual(
      runHook({ hookEventName, conversationId: 'c2' }, { ANTIGRAVITY_CUA_APP_PATH: outdated }),
      {},
    );
  }
});

test('unbuilt plugin directory fails open silently', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cua-unbuilt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  const scriptCopy = join(dir, 'scripts', 'run-hook.sh');
  copyFileSync(HOOK, scriptCopy);

  for (const hookEventName of ['PreInvocation', 'Stop']) {
    assert.deepEqual(runHook({ hookEventName, conversationId: 'c3' }, {}, scriptCopy), {});
  }
});
