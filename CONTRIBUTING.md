# Contributing to Nova

Thank you for your interest in contributing!

## Development setup

1. Install Node.js 24 or newer.
2. Install dependencies:
   ```bash
   npm ci
   ```
3. Run the verification suite before and after your changes:
   ```bash
   npm run verify
   ```

## Pull request guidelines

- **Small, focused PRs** — keep each pull request to one topic so it is easy to review and revert if needed.
- **Verification required** — `npm run verify` (`tsc --noEmit` and `vitest run`) must pass on both Linux and Windows CI.
- **Commit messages** — use short, conventional commit subjects (for example, `fix: guard Windows-only tray test`, `feat: add English i18n strings`).

## Hard rules

- **`windowsHide: true` on every spawn** — every `spawn`, `execFile`, or `execFileSync` call must pass `windowsHide: true` so background tasks never flash a console window on Windows.
- **Loopback only** — never bind the server beyond `127.0.0.1`. Do not weaken origin, host, or session-token checks.
- **No secrets or personal paths** — never commit `config.json`, `.env*`, API keys, tokens, or machine-specific paths.
