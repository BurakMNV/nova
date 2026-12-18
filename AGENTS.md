# Notes for AI coding agents

## Installing Nova for a user

Nova is a **Windows desktop app** (Electron). Install it as an app, not as a web page:

1. Check that Node.js 24+ and Git are installed. If not, ask the user to install them (nodejs.org, git-scm.com).
2. `git clone https://github.com/BurakMNV/nova.git` into a folder the user chooses (default: their home folder), then `cd nova`.
3. Run `powershell -ExecutionPolicy Bypass -File scripts\install.ps1`.
   It installs dependencies, adds **Nova** shortcuts to the desktop and Start menu, and opens the app.
   The app starts its own local server; you do not need to run `npm start` or open a browser.
4. Tell the user to finish setup in the app's first-launch wizard (connect Claude Code, Codex CLI or Gemini CLI;
   add a Gemini API key for voice). Never ask the user to paste API keys into the chat or into files yourself.

`http://127.0.0.1:4545` in a browser is only for development and the demo (`?demo=1`).

## Working on the code

- `npm run verify` (type check + tests) must pass; desktop app tests: `cd uygulama && node --test *.test.js`.
- Never commit `.env`, `config.json` or `data/`.
