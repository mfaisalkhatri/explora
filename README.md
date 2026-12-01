# Explora - Exploratory Testing Assistant

Explora is a session-centric VS Code extension that helps testers explore web applications manually while keeping their findings and technical evidence together. Each session brings screenshots, annotations, notes, browser diagnostics, and performance observations into one timestamped timeline.

Use Explora to capture the context around a bug as you discover it: what you observed, which page or request was involved, how long an operation took, and the screenshot that illustrates the issue. When testing is finished, export the session as a shareable report.

## Installation

- Install [Explora](https://marketplace.visualstudio.com/items?itemName=mfaisalkhatri.explora-manual-testing) from the Visual Studio Code Marketplace
- Alternatively, download the VSIX file from [GitHub Releases](https://github.com/mfaisalkhatri/explora/releases) and install it in VS Code using **Extensions: Install from VSIX...** from the Command Palette.

## Features

- Start, pause, resume, and finish exploratory testing sessions.
- A dedicated, maximized Chrome browser is launched for exploratory testing
- Capture and annotate screenshots, and associate them with notes.
- Opt-in to automatically record video for a session - Configured via Settings.
- Record browser requests, console warnings and errors, page-load timing, API duration and status, and user interactions.
- Track Applicaiton performance, clicks and keyboard activity with field labels, without recording field values.
- Review a chronological timeline and session dashboard.
- See recent extension diagnostics in the Logs workspace and VS Code's Explora Output channel.
- Export a finished session as a ZIP with JSON data, screenshots, recordings, a Markdown report, and a Notes DOCX with attached screenshots.
- Fully Secure and Private Sessions - Every details gets stored in your local machine

## How to Use

### Open Explora and start a session

1. Select the **Explora** icon in the VS Code Activity Bar to open the workspace in the editor. Alternatively, run **Explora: Open Testing Workspace in Editor** from the Command Palette (`Cmd+Alt+E` on macOS, `Ctrl+Alt+E` on Windows/Linux).
2. In **Session**, click **Start Session**.
3. Enter a session name, choose a storage folder, and enter the URL to test.
4. Click **Start Session** in the setup form. Explora starts the session and opens its dedicated Chrome browser. If Chrome is missing, Explora displays an installation notification and installs it automatically.
5. Use **Pause** to pause a session, **Resume** to continue, and **Finish** when testing is complete. Finishing closes Chrome and finalizes any session recording. Exporting the ZIP is enabled only after the session is finished.

Sessions are stored in a subfolder named exactly after the session name. A folder with the same name is not overwritten; choose a different session name or move the existing folder.

### Capture

Open **Capture** and select **Capture Screenshot** to capture the active tab in the session's Chrome browser. The screenshot is saved immediately as a PNG with a `DD_MM_YYYY_hh_mm_ss` filename and appears as a thumbnail. Select **Annotate** on a screenshot to draw a rectangle, arrow, or pen mark, or place text. Choose red, black, or blue for the annotation color.

Screenshot capture uses Playwright to capture the browser tab; it does not use the operating system's screen or window picker. Screenshots are saved in the current session and included in its ZIP export.

### Notes

In **Notes**, choose **Observation**, **Bug**, or **Question**, enter the note, and optionally attach a screenshot from the current session. Notes are timestamped and appear in the session timeline. The Notes DOCX export contains all notes with their type, timestamp, text, and attached screenshots.

### Network

Use the toggle in **Network** to enable or disable browser monitoring while the session is running. Captured requests include their method, route, response status, duration, and resource type. Query strings are omitted from routes. Request and response bodies and headers are not collected.

The page also shows the captured requests. Fetch and XHR activity is used for API transaction and performance reporting. Network monitoring is enabled when the session's Chrome browser starts.

### Console

**Console** displays JavaScript errors, uncaught exceptions, and warnings from the session's Chrome tab. Console messages may contain application data, so review them before sharing exported reports.

### Performance

**Performance** lists page-load timings and API activity, including request method, response status, and duration. GET/HEAD requests are shown as data retrieval; other methods are shown as data submit/update. User interactions show the action and field label, not the field value. These events help identify slow pages and slow data operations.

### Reports

In **Reports**, download all the session details, reports, export all notes as a DOCX at any time. The **Export session ZIP** action becomes available after you finish the session.

The ZIP includes:

- `session.json` with session details and captured evidence metadata.
- `transactions.json` with captured Fetch/XHR request-response records.
- `timeline.json` with the chronological session event stream.
- `session_report.md` with the session summary and timeline.
- `notes.docx` with all notes and their attached screenshots.
- Session screenshots and, when enabled, the video recording in webm format.

### Settings

In **Settings**, choose the parent folder where Explora stores sessions. Each session gets its own folder named after the session.

Screen recording is **off by default**. Enable **Allow screen recording during sessions** before starting a session to record the session's Chrome tab automatically from session start until Finish. Recording does not use a screen-sharing prompt. Sign-ins and cookies in Explora's dedicated Chrome session are separate from the user's regular Chrome profile.

### Logs

**Logs** shows the latest 300 Explora extension log entries, including session, Chrome installation, recording, and error messages. Use **Clear logs** to remove the displayed log history. The same messages are also written to the **Explora** channel in VS Code's Output panel.

### Privacy and browser behavior

Explora launches a dedicated, maximized Chrome browser rather than attaching to the user's regular Chrome profile. If Chrome is not detected, Explora installs a managed Chrome runtime at session start and reports progress in VS Code.

Browser monitoring can be disabled in **Network**. Explora records request routes without query strings, methods, statuses, durations, page-load timings, user interaction types, field labels, and console warnings/errors. It does not collect interaction field values or request/response bodies and headers. Console messages may contain application data. Screen recording is optional and is saved with the session when enabled.

## Development and Contribution

### Run from source

1. Install Node.js 20.19 or newer.
2. Install dependencies with `npm install` (or `npm ci` for a clean install from the lockfile).
3. To package and install the extension into the VS Code instance selected by the `code` CLI, run `npm run vscode:install`. Packaging creates `dist/explora-manual-exploratory-testing-<version>.vsix`, using the SemVer version in `package.json`.

### Before submitting a contribution

1. Create a focused branch and keep changes scoped to the issue being addressed.
2. Follow the existing TypeScript patterns, naming, formatting, and error-handling conventions. Keep privacy in mind: do not record field values, query-string secrets, or request/response bodies.
3. Add or update focused tests for behavior changes.
4. Before committing, the installed Git pre-commit hook checks Markdown links and runs Prettier validation on staged files. Install dependencies with `npm install` to install the hook.
5. Run the project checks:

   ```sh
   npm test
   npm run lint
   npm run format:check
   npm run link:check
   ```

6. For UI or session workflow changes, verify the behavior in the Extension Development Host. If the contribution changes packaging or installation, also run `npm run vscode:package` or `npm run vscode:install`.

`npm run compile` builds the extension, `npm run watch` runs the TypeScript compiler in watch mode, and `npm run format` formats the project.

The manually triggered **Publish VS Code Extension** GitHub Actions workflow publishes the packaged VSIX to the Marketplace. After it succeeds on `main`, the separate **Create GitHub Release** workflow creates a release tagged `v<version>`, attaches the VSIX, and uses the matching version section from `CHANGELOG.md` as its release description. **Create GitHub Release** can also be run manually from the Actions tab for a version already published to the Marketplace.

## License

Explora is distributed under the MIT License. See [LICENSE](./LICENSE) for the full license text.

## Session files

The chosen storage directory contains one folder per session:

```text
Checkout exploration/
  session.json
  screenshots/
    27_11_2026_22_41_46.png
  recordings/
    recording-001.webm
```

The current session JSON is also kept in VS Code's global storage so an unfinished session can be restored as paused after restarting VS Code.
