# Antigravity Computer Use (`antigravity-cua`)

macOS desktop Computer Use is provided by the `antigravity-cua` plugin (`js` and `js_reset` MCP tools), powered locally by `ChatGPT.app`'s bundled Codex CUA runtime (`@oai/sky`).

## Tool Selection
- Use Computer Use (`js` / `js_reset`) when interacting with native macOS desktop applications, visually inspecting app UI, or automating GUI flows that lack a CLI/API.
- Prefer direct shell commands, APIs, MCP connectors, or Antigravity's built-in `browser` subagent / `chrome-devtools` MCP for non-GUI tasks and web browsing unless the user specifically wants desktop UI control.
- On the first `js` call of a session (or after `js_reset`), follow the runtime documentation returned by the tool (`await cua.getState()` or `let app = await cua.getApp("App Name")`).
- If the user asks for desktop Computer Use while `js` / `js_reset` are unavailable (or a `[antigravity-cua] Unavailable:` notice was injected at session start), do not silently improvise with AppleScript/JXA — report the exact missing prerequisite (install or update `/Applications/ChatGPT.app` from `https://chatgpt.com/download/`, or run `scripts/build.sh`) and mention macOS Accessibility & Screen Recording permissions.

## App Approval & Safety
- Per-app approvals are enforced by macOS Computer Use. Never attempt to control or approve Antigravity itself (`com.google.antigravity`) or terminal emulators (`Terminal`, `iTerm2`, etc.).
- When a tool result says Computer Use needs approval and instructs you to run `scripts/cua-apps.sh allow <App>`, run that command (giving the user enough time to authenticate with Touch ID or login password), then retry the Computer Use call.
- When the task finishes, tell the user which apps were newly always-allowed and offer to revoke them with `scripts/cua-apps.sh revoke <App>`.
