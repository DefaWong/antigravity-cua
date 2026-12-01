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

test('missing ChatGPT.app injects a quiet SessionStart hint and stays silent on PreInvocation/Stop', (t) => {
  const missing = join(temporary(t), 'NoSuchChatGPT.app');
  const start = runHook({ hookEventName: 'SessionStart', conversationId: 'c1' }, { ANTIGRAVITY_CUA_APP_PATH: missing });
  assert.equal(start.injectSteps?.length, 1);
  const text = start.injectSteps[0].systemMessage.systemMessage;
  assert.match(text, /\[antigravity-cua\] Unavailable/);
  assert.match(text, /https:\/\/chatgpt\.com\/download\//);
  assert.match(text, /Do NOT mention this during unrelated tasks/);

  assert.deepEqual(
    runHook({ hookEventName: 'PreInvocation', conversationId: 'c1' }, { ANTIGRAVITY_CUA_APP_PATH: missing }),
    {},
  );
  assert.deepEqual(
    runHook({ hookEventName: 'Stop', conversationId: 'c1' }, { ANTIGRAVITY_CUA_APP_PATH: missing }),
    {},
  );
});

test('incomplete or outdated ChatGPT.app injects an update hint on SessionStart', (t) => {
  const outdated = join(temporary(t), 'ChatGPT.app');
  mkdirSync(outdated, { recursive: true });
  const start = runHook({ hookEventName: 'SessionStart', conversationId: 'c2' }, { ANTIGRAVITY_CUA_APP_PATH: outdated });
  assert.equal(start.injectSteps?.length, 1);
  const text = start.injectSteps[0].systemMessage.systemMessage;
  assert.match(text, /missing or outdated/);
  assert.match(text, /https:\/\/chatgpt\.com\/download\//);
});

test('unbuilt plugin directory injects a scripts/build.sh hint on SessionStart', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-cua-unbuilt-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  const scriptCopy = join(dir, 'scripts', 'run-hook.sh');
  copyFileSync(HOOK, scriptCopy);

  const start = runHook({ hookEventName: 'SessionStart', conversationId: 'c3' }, {}, scriptCopy);
  assert.equal(start.injectSteps?.length, 1);
  const text = start.injectSteps[0].systemMessage.systemMessage;
  assert.match(text, /build\.sh/);
});
