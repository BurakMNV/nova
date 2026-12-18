# Prior art: OpenJarvis

While planning Nova's computer abilities we compared it with
[OpenJarvis](https://github.com/open-jarvis/openjarvis) to see which features were missing.

**No code from OpenJarvis, or from projects derived from it, is included in this repository.**
Only ideas were taken, and they were implemented independently:

- **In-app control through the accessibility tree.** OpenJarvis reads the browser's accessibility
  tree with Playwright. Nova does the same for desktop windows with Windows UI Automation
  (`scripts/ui-otomasyon.ps1`, `src/server/bilgisayar-ui.ts`), behind an approval step.

Ideas noted for later, not implemented:

- a lightweight prompt-injection check for text that comes from web pages and other apps;
- background fact extraction after a conversation, with full-text search over notes;
- a morning brief and a queue of suggested actions waiting for approval.
