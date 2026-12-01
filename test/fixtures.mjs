// Shared fixtures for the Node unit tests: disposable directories and helpers.
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { sealRecord } from '../src/core/platforms.mjs';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

const records = realpathSync(mkdtempSync(join(tmpdir(), 'antigravity-cua-records-')));
sealRecord.path = () => join(records, 'macos-signatures.json');
process.on('exit', () => rmSync(records, { recursive: true, force: true }));

export const posixOnly = (reason) => process.platform === 'win32' && `needs POSIX: ${reason}`;

export function posixTests(reason) {
  if (process.platform !== 'win32') return test;
  return (name, options, fn) => test(name, { ...(typeof options === 'object' ? options : {}), skip: posixOnly(reason) },
    typeof options === 'function' ? options : fn);
}

export function temporary(t) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'antigravity-cua-test-')));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}

export function write(path, content = '', mode) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  if (mode !== undefined) chmodSync(path, mode);
  return path;
}

export function override(t, object, name, value) {
  const seen = overridden.get(t) ?? new Map();
  overridden.set(t, seen);
  const properties = seen.get(object) ?? new Set();
  seen.set(object, properties);
  if (!properties.has(name)) {
    properties.add(name);
    const descriptor = Object.getOwnPropertyDescriptor(object, name);
    t.after(() => (descriptor ? Object.defineProperty(object, name, descriptor) : delete object[name]));
  }
  Object.defineProperty(object, name, { value, configurable: true, writable: true, enumerable: true });
}
const overridden = new WeakMap();

export async function output(t) {
  const { terminal } = await import('../src/core/terminal.mjs');
  const seen = { out: '', err: '' };
  override(t, terminal, 'out', (text) => { seen.out += text; });
  override(t, terminal, 'err', (text) => { seen.err += text; });
  return seen;
}
