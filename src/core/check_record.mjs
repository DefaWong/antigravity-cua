// Per-account cache of macOS deep code-signature checks so launches skip re-verifying an unchanged ChatGPT.app.
// Builtins come from process.getBuiltinModule: runs on the launch path.
const { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } = process.getBuiltinModule('node:fs');
const { dirname, join } = process.getBuiltinModule('node:path');

import { accountHome } from './fsutil.mjs';

/** Per-account cache directory for antigravity-cua. */
export function cacheDirectory(env = process.env) {
  const home = accountHome(env);
  return join(home, 'Library/Caches/antigravity-cua');
}

/** The record at `path` as an object, or `{}` when it is missing or unusable. */
export function readRecord(path) {
  try {
    const record = JSON.parse(readFileSync(path, 'utf8'));
    return record && typeof record === 'object' && !Array.isArray(record) ? record : {};
  } catch {
    return {};
  }
}

/** True when the record at `path` holds `value` (a JSON string) under `name`. */
export const recorded = (path, name, value) => {
  const record = readRecord(path);
  return Object.hasOwn(record, name) && JSON.stringify(record[name]) === value;
};

/**
 * Set `name` to `value` (a JSON string) in the record at `path`, keeping other entries for which `keep(name)` is true.
 * Atomic, mode 0600; failures are ignored (the next launch simply re-verifies).
 */
export function writeRecord(path, name, value, keep = () => true) {
  const temporary = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    const others = Object.entries(readRecord(path)).filter(([other]) => other !== name && keep(other));
    writeFileSync(temporary, JSON.stringify({ ...Object.fromEntries(others), [name]: JSON.parse(value) }), { mode: 0o600, flag: 'wx' });
    renameSync(temporary, path);
  } catch {
    try { unlinkSync(temporary); } catch { /* not created */ }
  }
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Run `check(path)` unless `hit(path)` says the cached record already holds its result.
 * Concurrent launches share one check through `<path>.lock`.
 */
export function checkOnce(record, { hit, check }) {
  let path;
  try {
    path = record.path();
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  } catch {
    check(null);
    return;
  }
  if (hit(path)) return;
  let release = null;
  for (const deadline = Date.now() + record.wait; ;) {
    try {
      release = record.lock(`${path}.lock`);
    } catch {
      break;
    }
    if (release !== null || Date.now() >= deadline) break;
    if (hit(path)) return;
    sleep(50);
  }
  try {
    if (hit(path)) return;
    check(path);
  } finally {
    release?.();
  }
}
