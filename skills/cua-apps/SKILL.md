---
name: cua-apps
description: Manage permanently approved macOS desktop apps for Antigravity Computer Use (list, Touch ID allow, and revoke) and diagnose CUA runtime readiness. Use when the user asks which apps Computer Use can control, wants to approve or revoke an app, or hits a Computer Use permission/startup error.
---

# Manage Computer Use Approved Apps (`cua-apps`)

Antigravity Computer Use shares macOS per-app permanent approvals stored in:
`~/Library/Group Containers/2DC432GLL2.com.openai.sky.CUAService/Library/Application Support/Software/ComputerUseAppApprovals.json`.

The helper script lives in the plugin directory (typically `~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh`, or `${PLUGIN_ROOT}/scripts/cua-apps.sh`).

## Commands

```bash
# List currently always-allowed apps (no authentication needed)
~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh list
~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh list --json

# Permanently allow an app (triggers native macOS Touch ID / password prompt)
~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh allow "Notes"
~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh allow com.apple.Notes

# Revoke a permanently allowed app (triggers native macOS Touch ID / password prompt)
~/.gemini/config/plugins/antigravity-cua/scripts/cua-apps.sh revoke "Notes"
```

## Guidelines

- `allow` and `revoke` wait up to 5 minutes for the user to confirm Touch ID or login password; always let the command run without cutting it off early (`NotificationTimeoutSeconds: 300`).
- Running Computer Use sessions pick up approval changes immediately — no restart needed.
- Never attempt to allow forbidden host/terminal apps (`Terminal`, `iTerm2`, `ChatGPT`, `Antigravity`).
- High-risk apps (browsers, password managers, iPhone Mirroring) print a risk warning before asking for authentication; make sure the user understands the warning.

## Troubleshooting

1. **Missing `ChatGPT.app` runtime**: Ensure the official Apple Silicon `ChatGPT.app` is installed at `/Applications/ChatGPT.app` (or set `ANTIGRAVITY_CUA_APP_PATH`).
2. **Missing `bin/cua-owner-auth` or `node_modules`**: Run `~/.gemini/config/plugins/antigravity-cua/scripts/build.sh`.
3. **macOS TCC permissions (Accessibility / Screen Recording)**: Grant Accessibility and Screen Recording to `Codex Computer Use` (`com.openai.sky.CUAService`) in **System Settings → Privacy & Security**.
4. **Diagnostic logs**: Metadata-only logs are written to `~/Library/Logs/AntigravityCUA/` (disable with `ANTIGRAVITY_CUA_DIAGNOSTIC_LOG=0`).
