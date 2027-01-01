<p align="center">
  <img src="docs/assets/cover.png" alt="Nova — Personal AI Assistant" width="100%">
</p>

<p align="center"><b>English</b> · <a href="README.tr.md">Türkçe</a> · <a href="https://burakmnv.github.io/nova/">Website</a></p>

# Nova — Personal AI Assistant

**Nova is a local, voice-driven personal AI assistant that runs the AI coding agents you already use.
Whichever of Claude, GPT and Gemini you connect becomes one team: tell Nova what you need, and the
work goes to the right agent while you watch it run.**

<table>
  <tr>
    <td><img src="docs/assets/screens/nova.png" alt="Nova home: the orb, live job cards and the command box"></td>
    <td><img src="docs/assets/screens/ajanlar.png" alt="Agents view: Claude, GPT and Gemini with their sessions and jobs"></td>
  </tr>
  <tr>
    <td><img src="docs/assets/screens/analiz.png" alt="Analysis view: job counts, subscription limits and the job table"></td>
    <td><img src="docs/assets/screens/projeler.png" alt="Projects view: project folders and their active jobs"></td>
  </tr>
</table>

<sub>Screenshots use the built-in demo data. The interface is in English or Turkish: Nova follows your system language, and you can switch in Settings → Language.</sub>

## What it does

- **Voice assistant.** Say "Hey Nova" and talk. Nova turns what you say into clear instructions,
  and you can interrupt it while it speaks.
- **One team from what you have.** Jobs go to Claude Code, the Codex CLI (GPT) or the Antigravity
  CLI (Gemini) — only the ones you have connected. Sessions, jobs and results update live, and any
  job can be stopped.
- **No folder needed.** Start a job without choosing a project and let Nova find files by name on all your fixed disks. System
  and hidden folders and files that look like secrets are left out.
- **Limits at a glance.** 5-hour and weekly usage for each connected subscription.
- **Computer abilities.** Everyday actions (open an app or file, volume, brightness, media, windows,
  screenshots, clipboard, timers, power) and in-app clicking and typing, with approval for anything
  risky — see [safety](#computer-abilities-and-safety).
- **Desktop app.** An Electron window with a tray icon, a floating desktop orb and background listening for the wake word.
- **Single-brain screen tasks.** Multi-step desktop work runs through one reasoning loop that sees the screen, uses apps, PowerShell and the web, and adapts if a step fails.
- **Voice shortcuts.** Teach Nova custom triggers ("when I say X, do Y") for music, sites, computer actions or team jobs.
- **Music and video playback.** Play songs, playlists or videos on Spotify and YouTube and control active Windows media sessions.
- **Quick search (Ctrl+K).** Jump across screens, projects, sessions, jobs, resources, presets and `/commands` from one palette, plus in-chat search.
- **Token usage and live diagram.** Track daily token consumption, cache share and parallel time saved in Analysis, and switch Agents to a live orchestration diagram.
- **Window tiling, network repair and 30 voices.** Arrange open windows side by side or in a grid, diagnose and repair local internet/Wi-Fi issues, and pick from 30 live voices with previews.

Everything runs on your own computer. The panel listens on `127.0.0.1` only.

## Install

Nova is a Windows desktop app. You do not need to be a programmer.

**Download [Nova-Setup.exe](https://github.com/BurakMNV/nova/releases/latest) and double-click it.** It needs Windows 10 or 11 (64-bit) and nothing else:
Node.js is included. A short wizard (English or Turkish, following Windows) installs or updates Nova, and warns you
before an older version replaces a newer one.

- The installer is not code-signed yet, so Windows may show "Windows protected your PC". Check that you downloaded it
  from this repository, then choose **More info → Run anyway**. `SHA256SUMS.txt` on the release page has the checksum.
- The first launch downloads the Claude connection (Anthropic's Agent SDK, about 175 MB) from npm. It has its own license,
  so it is not part of the installer.
- Your settings and data live in `%APPDATA%\Nova` and survive updates and uninstalls. Keep your own files out of the folder
  Nova is installed in: updates and uninstalls replace or delete that whole folder.
- Nova asks GitHub for a newer release when it opens and every six hours, and shows **Update available**. One click downloads it,
  checks its SHA-256 and reopens Nova. Nothing is installed until you click. (From 1.1.1 or older, run the new installer once.)
- Voice needs no Python and no graphics card. The first launch downloads the engine ([whisper.cpp](https://github.com/ggml-org/whisper.cpp), MIT)
  and the "Hey Nova" model, about 70 MB; your first dictation downloads its own model, about 190 MB. Audio is transcribed on your computer.
  If Nova asks for it, install the [Microsoft Visual C++ runtime](https://aka.ms/vs/17/release/vc_redist.x64.exe).
- "Hey Nova" with the window closed is off until you turn it on in **Settings → Hey Nova**. Optional voice matching needs the source install and Python 3.

### Install from source

**1. Install the prerequisites** (once):

| Program | Why | Where |
| --- | --- | --- |
| Node.js 24 or newer | Runs Nova | <https://nodejs.org> (LTS installer) |
| Git | Downloads Nova | <https://git-scm.com/downloads> |

**2. Install Nova.** Press Start, type `PowerShell`, press Enter, then paste:

```powershell
git clone https://github.com/BurakMNV/nova.git; cd nova; powershell -ExecutionPolicy Bypass -File scripts\install.ps1
```

This installs everything, adds a **Nova** shortcut to your desktop and Start menu, and opens the app.
From then on, open Nova from that shortcut.

**Or let your AI agent do it.** Paste this into Claude Code, Codex or Gemini CLI:

> Install Nova from https://github.com/BurakMNV/nova as a Windows desktop app. Follow AGENTS.md in the repository.

To look around without installing the app, run `npm ci` and `npm start` in the `nova` folder and open
<http://127.0.0.1:4545/?demo=1> in your browser (demo data).

## First launch

The setup wizard checks for Claude Code, Codex CLI and Antigravity (`agy`) or Gemini CLI. If a provider is missing, the wizard shows its install and sign-in steps.

| Provider | Install if needed | Sign in |
| --- | --- | --- |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | Open `claude` and run `/login`. |
| Codex CLI | `npm install -g @openai/codex` | Run `codex login`. |
| Gemini CLI | `npm install -g @google/gemini-cli` | Run `gemini` and sign in with Google. If you use Antigravity, sign in there and make `agy` available on `PATH` or set `agyYolu`. |

Select **Check again** after signing in. One connected provider is enough to run jobs. You can reopen the wizard from **Settings → Setup and connections** and add your project folder there.

The voice assistant works with an API key from any company. Paste it in the wizard’s **Voice assistant** section; Nova recognizes the company from the key, or you pick it from the list. Any OpenAI-compatible address can be added under **Another company**. With a Gemini key the conversation is live and the assistant can hand jobs to the team; with other companies your speech is transcribed on your computer and the answer is read aloud. Nova accepts the key only from `127.0.0.1` and writes it to the local `.env` file.

Keep this key secret, like a password: `.env` is in `.gitignore`, so it never enters the repository; do not paste it into issues or screenshots.

## Example: working with Blender

Nova's Claude jobs use your own Claude Code setup, including the MCP servers you installed.

1. Install [Blender](https://www.blender.org) and its MCP add-on, then add the Blender MCP server to
   Claude Code (follow the add-on's instructions) and keep Blender open.
2. Say to Nova: *"Open a Claude job in my game project and continue modelling the character in Blender."*

The Claude job sees the Blender tools and works in Blender; you follow it on the panel. The same
works for any MCP server or tool you have connected.

## Computer abilities and safety

Nova can act on your computer, so it is built to ask first:

- **Approval for risky actions.** Shutting down, restarting, sleeping, signing out and force-closing
  an app show an approval card; nothing happens until you confirm. Spending money, deleting,
  publishing and sending messages also go through an approval card.
- **No program files.** Opening `.exe`, `.bat`, `.cmd`, `.ps1`, `.msi`, `.lnk` and similar files
  through Nova is blocked.
- **Sensitive fields stay untouched.** In-app typing never writes into or reads password, card or
  ID-number fields; banking and payment pages need approval.
- **Screen control (optional, Windows).** Turn it on in Settings → Screen control and Nova carries out a multi-step task by
  looking at the screen, with the [Open Skydive](https://github.com/Valen-Team/open-skydive) input engine built in (Apache-2.0,
  nothing else to install). It asks before steps like send or delete. While a task runs, an image of that screen goes to
  Google with your own Gemini key; it is off by default.
- **Stop at any time.** While Nova is controlling the screen, press **Esc twice** to stop it.
- **Local only.** The panel binds to `127.0.0.1` and uses a per-install token; it is never exposed to
  your network.

## Control from your phone

You can check running jobs, answer questions, approve plans and tool permissions, and send messages from your phone over your private Tailscale network.

1. Install [Tailscale](https://tailscale.com) on your PC and your phone, and sign in to the same account on both.
2. In the Tailscale admin console, make sure **MagicDNS** and **HTTPS** are turned on.
3. On your PC, run:

```powershell
tailscale serve --bg 4755
```

4. In Nova, open **Settings → Phone**, set a PIN (6–12 digits), turn phone access on, and scan the QR code with your phone camera.

- **Revoke or turn off.** Revoke a single device or all devices anytime from **Settings → Phone**. To stop the Tailscale HTTPS route on your PC, run `tailscale serve --https=443 off`.
- **Keep it private.** Do not enable Tailscale Funnel and do not open router or firewall ports. Nova listens on `127.0.0.1` only.
- **Keep your PC awake.** Your PC must stay powered on and awake with Nova running for your phone to connect.

## Make it yours

Copy `config.example.json` to `config.json` and change what you need. `~` means your home folder.

| Key | Default | Description |
| --- | --- | --- |
| `port` | `4545` | Port of the panel (`1024`–`65535`). |
| `claudeHome` | `~/.claude` | Claude Code folder (session logs, skills, commands). |
| `projeKokleri` | `[]` | Folders scanned one level deep for the project list. |
| `allowedRoots` | `[]` | Extra folders the assistant may browse and read, for example on a removable drive. Fixed disks are already included, except system and hidden folders and files that look like secrets. |
| `budgetScript` | `""` | Optional script that prints GPT/Gemini quota JSON. Off when empty. |
| `codexWrapperScript` | `""` | Optional wrapper for GPT jobs. Empty means plain `codex exec`. |
| `geminiWrapperScript` | `""` | Optional wrapper for Gemini jobs. Empty uses a detected CLI. |
| `bashYolu` | `""` | Override the platform’s Bash path (Git Bash on Windows). |
| `agyYolu` | `""` | Path to the Antigravity CLI if it is not on `PATH`. |
| `oturumPencereDk` | `30` | Minutes before an idle Claude Code session leaves the active list. |
| `bitenSaat` | `48` | Hours a finished job stays visible. |
| `beyinKasa` | `""` | Optional notes-vault folder. Off when empty. |
| `beyinPython` | `""` | Optional Python path for the notes vault. |
| `calismaModu` | `"yerel"` | `"yerel"` for a personal computer, `"is"` to require a PIN for voice-started jobs. |
| `beyinProjeler` | `{}` | Optional folder-to-vault project mapping. |
| `projeGruplari` | `[]` | Custom project groups. Empty shows Recent and All projects. Groups use `id`, `ad` and optional `kapali`, `oncelik`, `adIcerir`, `adlar` and `yolAlti` rules. |
| `asistan` | `{"ad":"Nova","kurum":"","ton":"kısa, kendinden emin ve sıcak","ses":"Aoede","izinliYollar":"kullanıcının ev klasörü","ekKurallar":""}` | Voice, tone and instructions in Settings → Assistant. The allowed-paths label describes access. Use `allowedRoots` to grant access to additional folders. |

More accurate but slower dictation: set `ORKESTRA_DIKTE_MODEL=large-v3-turbo-q5_0` in your environment (one-time 574 MB download).
Outside Windows, install whisper.cpp yourself so that `whisper-server` is on `PATH`.

The computer action catalogue is in `src/server/bilgisayar-katalog.ts`.

## Development

```powershell
npm run verify        # type check and tests
node --test uygulama/ # desktop app tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[GNU AGPL-3.0](LICENSE). You may use, change and share Nova; if you share a changed version, or run it for others over a network, you must publish your source under the same license.

### Optional local voice matching for background wake

Nova can optionally match the speaker before a background "Hey Nova" wake opens the
window. Quit Nova while enrolling (to free the microphone). This is the only voice
feature that needs Python 3. Run:

~~~powershell
powershell -ExecutionPolicy Bypass -File scripts/alice-ses-kur.ps1
npm run kimlik -- ekle YourName sahip
npm run kimlik -- anahtar
npm run kimlik -- ses-kaydet YourName --acik-riza
npm run kimlik -- ses-koruma ac
~~~

Enrollment captures three samples in memory with explicit consent. The voiceprint is
encrypted in the local operator store. Disable matching with
npm run kimlik -- ses-koruma kapat and delete a stored voiceprint with
npm run kimlik -- ses-sil YourName. Use your existing operator name if already enrolled.

The optional WeSpeaker model is provided by the WeSpeaker project, [model card](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM),
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), packaged with
metadata for [Sherpa-ONNX](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models).
The installation verifies the artifact SHA-256. Recognition uses the local model and an
encrypted template, and fails closed on errors when enabled. Short utterances may be rejected.
This is a background wake filter only, with no replay/liveness guarantee. Manual opening and
subsequent live audio are outside its scope. Existing approval and PIN rules still apply.
