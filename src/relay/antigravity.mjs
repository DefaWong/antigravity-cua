// Antigravity relay: stdio MCP server & lifecycle hook handler for Google Antigravity (App, IDE, CLI)
// in front of ChatGPT.app's bundled Codex Computer Use runtime (`src/core/runtime.mjs`).
//
// Antigravity writes MCP initialization instructions to disk instead of injecting them into model context,
// rejects eager tools with a top-level `oneOf` (conflicting with `toolSummary`), has no separate Codex
// commentary channel for `::browser-complete{...}` markers, and may immediately cancel `elicitation/create`
// requests. Plugin command hooks (`--hook`) talk to this relay over a private Unix
// socket scoped to the Antigravity host PID: they inject original instructions once per conversation via
// `injectSteps` and send upstream `turn_ended` on `Stop` while isolating concurrent conversations/subagents
// via `_meta["antigravity.google/conversation_id"]`. When Antigravity cannot show a native-app approval
// form, the call result guides the model to run `scripts/cua-apps.sh allow <App>` (Touch ID / password).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APPROVAL_TIMEOUT_MS,
  isMainModule,
  mergedToolDescriptor,
  nativeAppApprovalOptions,
  nativeApprovalForm,
  nativeAppApprovalResponse,
} from './client.mjs';
import {
  approvalHint as hookRelayApprovalHint, askRelays, asError, controlDirectory as hookRelayDirectory,
  DEFAULT_APPS_SCRIPT, INSTRUCTIONS_HEADER, launcherOf, runHookRelay, SHUTDOWN_DRAIN_TIMEOUT_MS,
  UNSHOWN_ANSWER_MS,
} from './hook-relay.mjs';

export { DEFAULT_APPS_SCRIPT, INSTRUCTIONS_HEADER, launcherOf, SHUTDOWN_DRAIN_TIMEOUT_MS };

const PLUGIN_ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const DEFAULT_RUNTIME = join(PLUGIN_ROOT, 'src', 'core', 'runtime.mjs');

/** The Antigravity hook events registered in `hooks.json`, with the upstream turn-end event each maps to. */
export const HOOK_EVENTS = {
  SessionStart: null,
  PreInvocation: null,
  Stop: 'Stop',
};
/** Seconds Antigravity gives each hook (`timeout` in `hooks.json`); the hook times out slightly earlier. */
export const HOOK_TIMEOUTS = { SessionStart: 10, PreInvocation: 30, Stop: 60 };
/** Per-call metadata key Antigravity attaches to `tools/call` naming the active conversation or subagent. */
export const CONVERSATION_ID_META = 'antigravity.google/conversation_id';
/** Ancestors of the hook checked for a relay: `sh -c`, then `language_server` / `agy` (plus wrappers). */
const HOOK_ANCESTORS = 4;
const APPROVAL_REASON = 'Antigravity could not show the approval prompt';

/** Private directory of relay sockets. */
export function controlDirectory(options = {}) {
  const env = options.env ?? process.env;
  const override = env.ANTIGRAVITY_CUA_CONTROL_DIR ? 'ANTIGRAVITY_CUA_CONTROL_DIR' : 'LCU_ANTIGRAVITY_CONTROL_DIR';
  return hookRelayDirectory('antigravity-cua', override, options);
}

/** The tool-result text that replaces an approval prompt Antigravity did not show. */
export function approvalHint(app, appsScript = DEFAULT_APPS_SCRIPT) {
  return hookRelayApprovalHint(app, appsScript, APPROVAL_REASON);
}

/** Map Antigravity's Stop `terminationReason` to the upstream turn-end event. */
export function stopEventOf(terminationReason) {
  return terminationReason === undefined || terminationReason === '' || terminationReason === 'NO_TOOL_CALL'
    ? 'Stop' : 'Interrupt';
}

const CODEX_COMPLETION_MARKER = /::[a-z0-9_-]*complete\{|standalone assistant commentary message/i;
const CODEX_COMPLETION_START = /(?:^|\r?\n\r?\n)(?:##+\s+[^\r\n]*(?:completion|browser activity)[^\r\n]*\r?\n(?:\r?\n)?)?Each `?cua_repl\.js`? call opens or continues /i;
const CODEX_COMPLETION_PARAGRAPH = /browser activity|completion commentary|manual takeover|::[a-z0-9_-]*complete\{/i;
const CODEX_COMPLETION_HEADING = /^##+\s+.*(?:completion|browser activity)/i;
const NEXT_SECTION_HEADING = /\r?\n\r?\n(?=##\s)/;

/**
 * Strip ChatGPT/Codex-only completion commentary instructions (`::browser-complete{...}`) from a tool
 * description. Antigravity has no separate commentary channel and does not parse `::browser-complete`:
 * following that instruction causes models to emit a standalone completion message with no tool call
 * before switching to non-CUA tools, which Antigravity treats as end-of-turn (`NO_TOOL_CALL`).
 */
export function stripCodexCompletionInstructions(description) {
  if (typeof description !== 'string' || !CODEX_COMPLETION_MARKER.test(description)) return description;
  const matched = CODEX_COMPLETION_START.exec(description);
  if (matched) {
    const before = description.slice(0, matched.index);
    const body = description.slice(matched.index).replace(/^(?:\r?\n\r?\n)?(?:##+\s+[^\r\n]*\r?\n(?:\r?\n)?)?/, '');
    const nextHeading = NEXT_SECTION_HEADING.exec(body);
    const after = nextHeading ? body.slice(nextHeading.index + nextHeading[0].length) : '';
    return [before.trimEnd(), after.trimStart()].filter(Boolean).join('\n\n');
  }
  const paragraphs = description.split(/\r?\n\r?\n/);
  let index = paragraphs.findIndex(paragraph => CODEX_COMPLETION_MARKER.test(paragraph));
  if (index < 0) return description;
  while (index > 0 && CODEX_COMPLETION_PARAGRAPH.test(paragraphs[index - 1]) && !/^##\s/.test(paragraphs[index - 1])) {
    index -= 1;
  }
  if (index > 0 && CODEX_COMPLETION_HEADING.test(paragraphs[index - 1])) {
    index -= 1;
  }
  const prefix = paragraphs.slice(0, index).join('\n\n').trimEnd();
  const rest = paragraphs.slice(index);
  const nextHeading = rest.findIndex((paragraph, offset) => offset > 0 && /^##\s/.test(paragraph));
  const suffix = nextHeading >= 0 ? rest.slice(nextHeading).join('\n\n').trimStart() : '';
  return [prefix, suffix].filter(Boolean).join('\n\n');
}

/**
 * Adapt an upstream tool descriptor for Antigravity: flatten top-level `oneOf`/`anyOf`
 * (`mergedToolDescriptor`) and remove Codex-only `::browser-complete` commentary guidance from `js`.
 */
export function antigravityToolDescriptor(tool) {
  const merged = mergedToolDescriptor(tool);
  if (merged?.name !== 'js' || typeof merged.description !== 'string') return merged;
  const description = stripCodexCompletionInstructions(merged.description);
  return description === merged.description ? merged : { ...merged, description };
}

/** Run the relay on stdio. `hostPid` is the Antigravity process (`language_server` / `agy`) that started it. */
export function runAntigravityRelay({ env = process.env, directory = controlDirectory({ env }), ...options } = {}) {
  return runHookRelay({
    ...options, env, directory, name: 'antigravity', host: 'Antigravity', approvalReason: APPROVAL_REASON,
    harness: (relay) => {
      const { client, sessions, fallback, stateOf, finish, noteApproval } = relay;
      let current;

      async function onElicitation(params, { signal }) {
        const approval = nativeAppApprovalOptions(params);
        const server = relay.server;
        const clientCaps = server?.getClientCapabilities?.();
        if (approval) {
          if (clientCaps?.elicitation?.form) {
            try {
              const answer = await server.elicitInput(nativeApprovalForm(params, approval), {
                signal, timeout: APPROVAL_TIMEOUT_MS,
              });
              if (answer?.action === 'accept' && typeof answer.content?.choice === 'string') {
                return nativeAppApprovalResponse(params, answer.content.choice);
              }
              if (answer?.action === 'decline') return { action: 'decline' };
            } catch {
              // Fall through to cancel + approvalHint when the surface cannot answer elicitation.
            }
          }
          noteApproval(approval.resource);
          return { action: 'cancel' };
        }
        if (clientCaps?.elicitation) {
          try {
            const answer = await server.elicitInput(params, { signal, timeout: APPROVAL_TIMEOUT_MS });
            if (answer?.action === 'accept' || answer?.action === 'decline' || answer?.action === 'cancel') {
              return answer;
            }
          } catch {
            // Fall through to cancel.
          }
        }
        return { action: 'cancel' };
      }

      function instructionsFor(state) {
        if (state.told) return {};
        const instructions = client.instructions;
        if (!instructions) return {};
        state.told = true;
        return { systemMessage: instructions };
      }

      async function onHook({ hookEventName: event, conversationId, invocationNum, terminationReason }) {
        if (!Object.hasOwn(HOOK_EVENTS, event) || typeof conversationId !== 'string' || !conversationId) {
          throw new Error('Expected an Antigravity hook event and conversationId');
        }
        if (event === 'SessionStart') {
          current = conversationId;
          return instructionsFor(stateOf(conversationId));
        }
        if (event === 'PreInvocation') {
          const early = current === undefined ? sessions.get(fallback) : undefined;
          if (early) {
            if (invocationNum > 0) return early.told ? {} : instructionsFor(early);
            current = conversationId;
            if (early.told) stateOf(conversationId).told = true;
            if (early.active) await finish(fallback, early.active.calls > 0 ? 'Interrupt' : 'Stop').catch(() => {});
          }
          current = conversationId;
          const state = stateOf(conversationId);
          if ((invocationNum === undefined || invocationNum === 0) && state.active) {
            await finish(conversationId, state.active.calls > 0 ? 'Interrupt' : 'Stop').catch(() => {});
          }
          return instructionsFor(state);
        }
        // Stop
        const stopEvent = stopEventOf(terminationReason);
        if (current === undefined && sessions.has(fallback) && !sessions.has(conversationId)) {
          current = conversationId;
          if (sessions.get(fallback).told) stateOf(conversationId).told = true;
          await finish(fallback, stopEvent);
          return {};
        }
        if (!sessions.has(conversationId)) return {};
        await finish(conversationId, stopEvent);
        return {};
      }

      return {
        onHook,
        onElicitation,
        describeTool: antigravityToolDescriptor,
        sessionOf: ({ _meta }) => (typeof _meta?.[CONVERSATION_ID_META] === 'string' && _meta[CONVERSATION_ID_META]
          ? _meta[CONVERSATION_ID_META] : current),
      };
    },
  });
}

/**
 * Antigravity command hook: notify the relay for this Antigravity host process about `hookEventName`,
 * and print `injectSteps` for `SessionStart`/`PreInvocation` when the relay returns original instructions.
 * Always writes valid JSON (`{}` when nothing to inject) and exits 0 so Antigravity is never blocked.
 */
export async function runAntigravityHook({
  stdin = readFileSync(0, 'utf8'), env = process.env, directory = controlDirectory({ env }),
  parent = process.ppid, write = text => process.stdout.write(text),
} = {}) {
  let input;
  try {
    input = JSON.parse(stdin);
  } catch {
    write('{}');
    return;
  }
  const event = input?.hookEventName;
  const conversationId = input?.conversationId;
  if (!Object.hasOwn(HOOK_EVENTS, event) || typeof conversationId !== 'string' || !conversationId) {
    write('{}');
    return;
  }
  const payload = {
    hookEventName: event,
    conversationId,
    ...(typeof input.invocationNum === 'number' ? { invocationNum: input.invocationNum } : {}),
    ...(typeof input.terminationReason === 'string' ? { terminationReason: input.terminationReason } : {}),
  };
  const results = await askRelays(payload,
    { directory, parent, ancestors: HOOK_ANCESTORS, timeoutSeconds: HOOK_TIMEOUTS[event] });
  const unique = [...new Set(results.map(result => result.systemMessage)
    .filter(message => typeof message === 'string' && message))];
  if ((event === 'SessionStart' || event === 'PreInvocation') && unique.length) {
    write(JSON.stringify({
      injectSteps: unique.map(text => ({ systemMessage: { systemMessage: text } })),
    }));
    return;
  }
  write('{}');
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 1 && argv[0] === '--hook') {
    await runAntigravityHook().catch(() => process.stdout.write('{}'));
    return;
  }
  const command = argv.length ? argv : [process.execPath, DEFAULT_RUNTIME];
  await runAntigravityRelay({ command });
}

if (isMainModule(import.meta.url)) {
  main().catch(error => {
    console.error('Antigravity CUA MCP relay failed:', asError(error));
    process.exit(1);
  });
}
