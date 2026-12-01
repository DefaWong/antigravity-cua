// Lean macOS-only launcher for ChatGPT.app's bundled Codex Computer Use runtime (`@oai/cua-repl`).
// Validates /Applications/ChatGPT.app in place, wraps `@oai/sky/service` with our macOS lifecycle & Unicode
// typing wrapper, supervises turn-ended cleanup and stale-service recovery, and runs `cua-repl.mjs` on stdio.
const { randomUUID } = process.getBuiltinModule('node:crypto');
const { spawn } = process.getBuiltinModule('node:child_process');
const { constants: osSignals, userInfo } = process.getBuiltinModule('node:os');
const { basename, dirname, join, posix } = process.getBuiltinModule('node:path');
const { fileURLToPath } = process.getBuiltinModule('node:url');

import { isMain, run } from './entry.mjs';
import { real } from './fsutil.mjs';
import { startOriginalHost } from './macos_host.mjs';
import { MAC_APP_PATH, MAC_SOCKET_ENV, macSocketPath, macSocketPathProblem, resolveInstalledMacApp } from './platforms.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SKY_SERVICE = '@oai/sky/service';
const unique = (values) => [...new Set(values)];

/**
 * Recorded on the original runtime's environment so a nested launch from a CUA-started app re-derives our
 * variables instead of treating them as caller overrides.
 */
export const PARENT_ENV = 'LCU_PARENT_ENV';
const RUNTIME_FAMILY = /^(NODE_REPL|CUA_REPL|BROWSER_USE)_/i;
const ADAPTER_PRIVATE = 'LCU_MAC_CONTROL_SOCKET';
const HOST_PRIVATE = /^(CLAUDECODE|CLAUDE_PROJECT_DIR|CLAUDE_(CODE|AGENT_SDK|PREVIEW)_\w*|ANTHROPIC_(API_KEY|AUTH_TOKEN))$/i;

function digest(value) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193);
  return `${value.length}:${(hash >>> 0).toString(16)}`;
}
const plainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const own = (env, key) => (Object.hasOwn(env, key) ? env[key] : null);

export function defaultCodexHome(env) {
  return posix.join('HOME' in env ? env.HOME : userInfo().homedir, '.codex');
}

export function inheritedEnvironment(source) {
  const env = { ...source };
  const family = () => Object.keys(env).filter((key) => RUNTIME_FAMILY.test(key));
  if (!Object.hasOwn(env, PARENT_ENV)) return env;
  let record;
  try {
    record = JSON.parse(env[PARENT_ENV]);
  } catch {
    record = null;
  }
  delete env[PARENT_ENV];
  if (!plainObject(record) || !plainObject(record.runtime) || !plainObject(record.derived)) return env;
  for (const key of family()) delete env[key];
  for (const [key, value] of Object.entries(record.runtime)) {
    if (RUNTIME_FAMILY.test(key) && typeof value === 'string') env[key] = value;
  }
  for (const [key, entry] of Object.entries(record.derived)) {
    if (RUNTIME_FAMILY.test(key) || !Array.isArray(entry) || entry.length !== 2) continue;
    const [before, derived] = entry;
    const current = own(env, key);
    if ((current === null ? null : digest(current)) !== derived) continue;
    if (typeof before === 'string') env[key] = before;
    else delete env[key];
  }
  return env;
}

export function markDerived(base, env) {
  const runtime = {};
  const derived = {};
  for (const key of new Set([...Object.keys(base), ...Object.keys(env)])) {
    if (key === PARENT_ENV || HOST_PRIVATE.test(key)) continue;
    const before = own(base, key);
    if (RUNTIME_FAMILY.test(key)) {
      if (before !== null) runtime[key] = before;
      continue;
    }
    const after = own(env, key);
    if (key === ADAPTER_PRIVATE && after !== null) derived[key] = [null, digest(after)];
    else if (before !== after) derived[key] = [before, after === null ? null : digest(after)];
  }
  env[PARENT_ENV] = JSON.stringify({ runtime, derived });
  return env;
}

/** Build the child environment for the original macOS CUA runtime (desktop `computer` surface only). */
export function buildEnvironment(resolved, { audio = false, env: source = process.env } = {}) {
  const { resources, runtime, version, codexCli } = resolved;
  const moduleDir = join(runtime, 'lib/node_modules');
  const node = join(runtime, 'bin/node');
  const nodeRepl = join(runtime, 'bin/node_repl');
  const env = inheritedEnvironment(source);
  for (const key of Object.keys(env)) if (HOST_PRIVATE.test(key)) delete env[key];
  const existingPath = env.PATH ?? '/usr/bin:/bin';
  if (!('CODEX_HOME' in env)) env.CODEX_HOME = defaultCodexHome(env);
  const prepend = (key, ...first) => unique([
    ...first.filter(Boolean),
    ...(env[key] ?? '').split(':').filter(Boolean),
  ]).join(':');

  Object.assign(env, {
    PATH: `${join(runtime, 'bin')}:${existingPath}`,
    CUA_REPL_NODE_REPL_PATH: nodeRepl,
    NODE_REPL_NODE_PATH: node,
    NODE_REPL_NODE_MODULE_DIRS: prepend('NODE_REPL_NODE_MODULE_DIRS', moduleDir),
    NODE_REPL_TRUSTED_CODE_PATHS: prepend('NODE_REPL_TRUSTED_CODE_PATHS', env.CODEX_HOME, moduleDir, join(resources, 'plugins')),
  });

  // Desktop Computer Use only (zero Chrome manifest intrusion).
  env.CUA_REPL_ENABLED_SURFACES ??= 'computer';
  if (audio) {
    env.SKY_ENABLE_AUDIO = '1';
    env.NODE_REPL_ENABLE_AUDIO = '1';
  }
  env.CUA_REPL_BROWSER_ENV ??= 'codex-app';
  env.CODEX_CLI_PATH ??= codexCli;
  if (basename(dirname(resources)) === 'Contents') {
    env.SKY_CUA_SERVICE_PATH ??= join(runtime, 'lib/node_modules/@oai/sky/Codex Computer Use.app');
  }
  env.NODE_REPL_NATIVE_PIPE_CONNECT_TIMEOUT_MS ??= '1000';
  env.BROWSER_USE_AVAILABLE_BACKENDS ??= '';
  env.BROWSER_USE_TINYSKY_ENABLED ??= '1';
  env.BROWSER_USE_CODEX_APP_BUILD_FLAVOR ??= 'prod';
  env.BROWSER_USE_CODEX_APP_VERSION ??= version;
  env.NODE_REPL_DISABLE_ANALYTICS ??= '1';
  env.BROWSER_USE_DISABLE_AMBIENT_NETWORK ??= '1';

  if (!('NODE_REPL_REQUEST_META' in env)) {
    const identity = `agy-cua-${randomUUID()}`;
    env.NODE_REPL_REQUEST_META = JSON.stringify({
      'x-codex-turn-metadata': { session_id: identity, turn_id: `${identity}-connection` },
    });
  }
  return env;
}

/** Interpose our macOS Sky wrapper (Unicode typing fix, turn-ended cleanup, stale-service recovery). */
export function configureMacosLifecycle(runtime, env) {
  const wrapper = join(HERE, 'macos_sky_service.mjs');
  let supplied;
  if (env.NODE_REPL_TRUSTED_SERVICES === undefined) {
    supplied = { sky: SKY_SERVICE };
  } else {
    try {
      supplied = JSON.parse(env.NODE_REPL_TRUSTED_SERVICES);
    } catch {
      supplied = null;
    }
  }
  if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied) ||
      Object.values(supplied).some((value) => typeof value !== 'string')) {
    throw new Error('NODE_REPL_TRUSTED_SERVICES must be a JSON string map.');
  }
  if (![undefined, SKY_SERVICE, wrapper].includes(supplied.sky)) {
    throw new Error('A custom Sky trusted-service override conflicts with macOS native cleanup.');
  }
  env.NODE_REPL_TRUSTED_SERVICES = JSON.stringify({ ...supplied, sky: wrapper });
  env.NODE_REPL_TRUSTED_CODE_PATHS = unique([
    HERE,
    ...(env.NODE_REPL_TRUSTED_CODE_PATHS ?? '').split(':').filter(Boolean),
  ]).join(':');
  const sky = join(runtime, 'lib/node_modules/@oai/sky/dist/project/cua/sky_js/src');
  env.LCU_MAC_SKY_SERVICE_PATH = join(sky, 'service.js');
  env.LCU_MAC_SKY_CLIENT_PATH = join(sky, 'targets/mac/client.js');
  return join(env.SKY_CUA_SERVICE_PATH, 'Contents/SharedSupport/SkyComputerUseClient.app/Contents/MacOS/SkyComputerUseClient');
}

function runChild(command, env) {
  return new Promise((resolveStatus, reject) => {
    const child = spawn(command[0], command.slice(1), { env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (status, signal) => resolveStatus(status ?? 128 + (osSignals[signal] ?? 0)));
  });
}

export async function main(argv = process.argv.slice(2)) {
  const audio = argv.includes('--audio') || process.env.ANTIGRAVITY_CUA_AUDIO === '1';
  const appPath = process.env.ANTIGRAVITY_CUA_APP_PATH || MAC_APP_PATH;
  const resolved = resolveInstalledMacApp(appPath, { reuseRecordedSeal: true });
  const base = inheritedEnvironment(process.env);
  const env = buildEnvironment(resolved, { audio, env: base });
  const socketProblem = macSocketPathProblem(env);
  if (socketProblem) throw new Error(socketProblem);

  const client = configureMacosLifecycle(resolved.runtime, env);
  const launch = [env.NODE_REPL_NODE_PATH, join(resolved.runtime, 'lib/node_modules/@oai/cua-repl/bin/cua-repl.mjs')];

  const accountHome = userInfo().homedir;
  const clientHome = 'HOME' in env ? env.HOME : accountHome;
  if (MAC_SOCKET_ENV in env || !clientHome || real(clientHome) !== real(accountHome)) delete env.LCU_MAC_SERVICE_LOCK;
  else env.LCU_MAC_SERVICE_LOCK = `${macSocketPath(env).path}.lock`;

  const host = await startOriginalHost({ client, env, controlAddress: env.LCU_MAC_CONTROL_SOCKET });
  env.LCU_MAC_LIFETIME_SOCKET = host.address;
  try {
    return await runChild(launch, markDerived(base, env));
  } finally {
    await host.stop();
  }
}

if (isMain(import.meta)) run('antigravity-cua', () => main());
