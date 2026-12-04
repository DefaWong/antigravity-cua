# Antigravity Computer Use (`antigravity-cua`)

macOS (Apple Silicon) desktop Computer Use plugin for Google Antigravity, forked and pruned from [amontlabs/lcu](https://github.com/amontlabs/lcu).

Reuses the locally installed official `/Applications/ChatGPT.app` Codex Computer Use runtime (`@oai/cua-repl` + `@oai/sky` + `Codex Computer Use.app`) **in place** — zero modification to `ChatGPT.app`, zero Codex account login required, zero Chrome native-host manifest changes, and zero pollution of global `~/.gemini/config/mcp_config.json` or `hooks.json`.

## Features

- **Native Antigravity Plugin**: Self-contained `plugin.json` + `mcp_config.json` + `hooks.json` + `rules/AGENTS.md` + `skills/cua-apps/SKILL.md`, toggled cleanly from Antigravity's Customizations page.
- **Desktop Computer Use (`js`, `js_reset`)**: Inspect macOS AXUIElement trees, capture app screenshots, click, drag, scroll, press keys, and type text via the persistent JS REPL.
- **Unicode / Chinese Input Fix**: Automatically routes non-ASCII text through native paste (working around `openai/codex#27494`).
- **Turn Lifecycle & Session Isolation**: Antigravity `PreInvocation` / `Stop` hooks isolate concurrent conversations and subagents, clean up `SkyComputerUseService` turn state / event taps, and auto-recover stale services after `ChatGPT.app` updates without injecting `SessionStart` system messages into unrelated conversations.
- **Touch ID App Approval (`scripts/cua-apps.sh`)**: Manage permanently allowed apps behind macOS Touch ID / password (`bin/cua-owner-auth`), with automatic host-app self-approval protection (`host-guard`).

## Requirements

- macOS on Apple Silicon (`arm64`)
- Official [ChatGPT desktop app](https://chatgpt.com/download/) installed at `/Applications/ChatGPT.app` (Accessibility & Screen Recording granted to `Codex Computer Use`)
- Xcode Command Line Tools (`xcrun swiftc`) and `npm` (for one-time build)

## Build & Install

```bash
# 1. Install @modelcontextprotocol/sdk and compile bin/cua-owner-auth
./scripts/build.sh

# 2. Link into Antigravity's global plugins directory
ln -s /Users/john/Projects/Script/antigravity-cua ~/.gemini/config/plugins/antigravity-cua
```

## Manage Approved Apps

```bash
./scripts/cua-apps.sh list
./scripts/cua-apps.sh allow "Notes"
./scripts/cua-apps.sh revoke "Notes"
```

## Tests

```bash
npm test
```

## License

MIT (forked from [amontlabs/lcu](https://github.com/amontlabs/lcu)). The locally installed ChatGPT desktop app and its bundled runtime retain OpenAI's own terms.
