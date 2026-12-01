import type { Webview } from "vscode";
import type { SessionData } from "./types";

export interface WorkspaceState {
  session?: SessionData;
  captureFolder?: string;
  recordingEnabled: boolean;
  chromeRunning: boolean;
  chromeCaptureRunning: boolean;
  screenshotUris: Record<string, string>;
  logs: Array<{
    timestamp: string;
    level: "info" | "warning" | "error";
    message: string;
  }>;
}

export function renderWorkspace(webview: Webview, nonce: string): string {
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src data: blob: ${webview.cspSource}`,
    "media-src blob:",
  ].join("; ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <title>Explora</title>
  <style>
    :root {
      color-scheme: dark;
      --panel: var(--vscode-sideBar-background);
      --panel-2: var(--vscode-editor-background);
      --line: var(--vscode-panel-border);
      --muted: var(--vscode-descriptionForeground);
      --accent: var(--vscode-button-background);
      --accent-text: var(--vscode-button-foreground);
      --danger: #f07178;
      --good: #7bd88f;
      --warn: #f6c177;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 18px 14px 28px;
      color: var(--vscode-foreground);
      background: var(--panel);
      font: 13px/1.5 var(--vscode-font-family);
    }
    button, input, textarea, select { font: inherit; }
    button {
      border: 1px solid var(--line);
      border-radius: 5px;
      padding: 7px 10px;
      color: var(--vscode-foreground);
      background: var(--panel-2);
      cursor: pointer;
    }
    button:hover { border-color: var(--vscode-focusBorder); }
    button.primary { border-color: transparent; background: var(--accent); color: var(--accent-text); }
    button.danger { color: var(--danger); }
    button:disabled { opacity: .5; cursor: default; }
    input, textarea, select {
      width: 100%;
      border: 1px solid var(--line);
      border-radius: 5px;
      padding: 8px;
      color: var(--vscode-input-foreground);
      background: var(--vscode-input-background);
      outline-color: var(--vscode-focusBorder);
    }
    textarea { min-height: 78px; resize: vertical; }
    .brand { display:flex; align-items:center; gap:9px; margin-bottom:16px; }
    .brand-mark {
      width:28px; height:28px; border-radius:9px; display:grid; place-items:center;
      color:white; background:linear-gradient(145deg,#8b7bff,#4f8dff); font-weight:800;
    }
    h1 { font-size:17px; margin:0; letter-spacing:-.3px; }
    h2 { font-size:14px; margin:0 0 10px; }
    h3 { font-size:12px; margin:0 0 6px; }
    p { margin:5px 0; color:var(--muted); }
    .eyebrow { color:var(--muted); font-size:10px; text-transform:uppercase; letter-spacing:1px; }
    .workspace-shell { display:grid; grid-template-columns:150px minmax(0,1fr); gap:18px; align-items:start; }
    .tabs { display:grid; align-content:start; gap:4px; position:sticky; top:12px; padding:0 12px 0 0; border-right:1px solid var(--line); }
    .tab { width:100%; text-align:left; border:0; border-left:2px solid transparent; border-radius:4px; padding:8px 10px; color:var(--muted); background:transparent; }
    .tab:hover { background:var(--panel-2); }
    .tab.active { color:var(--vscode-foreground); border-left-color:var(--vscode-focusBorder); background:var(--panel-2); }
    .content { min-width:0; padding-top:0; }
    .card { border:1px solid var(--line); border-radius:8px; background:var(--panel-2); padding:12px; margin:0 0 11px; }
    .card-head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
    .status { display:inline-flex; align-items:center; gap:6px; color:var(--muted); font-size:11px; }
    .dot { width:7px; height:7px; border-radius:50%; background:var(--muted); }
    .dot.running { background:var(--good); box-shadow:0 0 8px #7bd88f88; }
    .dot.paused { background:var(--warn); }
    .row { display:flex; gap:7px; align-items:center; }
    .row > * { flex:1; }
    .stack { display:grid; gap:8px; }
    .toolbar { display:flex; flex-wrap:wrap; gap:7px; margin-top:10px; }
    .small { font-size:11px; }
    .path { overflow-wrap:anywhere; font-family:var(--vscode-editor-font-family); font-size:11px; }
    .event, .note, .metric {
      border-left:2px solid var(--line); padding:2px 0 9px 10px; margin:0 0 8px;
    }
    .metrics-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); gap:8px; }
    .dashboard-metric { border:1px solid var(--line); border-radius:6px; padding:9px; }
    .metric-value { font-size:19px; font-weight:700; }
    .screenshot-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(145px,1fr)); gap:10px; }
    .screenshot-card { min-width:0; border:1px solid var(--line); border-radius:6px; padding:7px; }
    .screenshot-card img { display:block; width:100%; aspect-ratio:16/10; object-fit:contain; background:#111; border-radius:4px; }
    .screenshot-card .path { margin:5px 0; }
    .note-image { display:block; max-width:min(100%,420px); max-height:240px; margin-top:7px; object-fit:contain; }
    details.card > summary { cursor:pointer; font-weight:600; }
    details.card > summary::marker { color:var(--muted); }
    .event-title { font-weight:600; }
    .event-time { color:var(--muted); font-size:10px; }
    .event-detail { color:var(--muted); overflow-wrap:anywhere; white-space:pre-wrap; }
    .event.network { border-color:#70a5ff; }
    .event.console { border-color:var(--danger); }
    .event.performance { border-color:var(--warn); }
    .event.interaction { border-color:#69c0b5; }
    .event.note, .event.screenshot, .event.recording { border-color:#ae8cff; }
    .event.log-error { border-color:var(--danger); }
    .event.log-warning { border-color:var(--warn); }
    .event.log-info { border-color:#70a5ff; }
    .badge { display:inline-block; padding:1px 6px; border-radius:10px; background:#f6c17722; color:var(--warn); font-size:10px; }
    .toggle { display:flex; align-items:center; gap:9px; }
    .toggle input { width:auto; }
    .code {
      max-height:190px; overflow:auto; white-space:pre-wrap; word-break:break-all;
      padding:9px; border-radius:5px; background:#0003; font:10px/1.4 var(--vscode-editor-font-family);
    }
    .empty { color:var(--muted); text-align:center; padding:22px 10px; }
    .timeline { margin-top:15px; }
    dialog {
      width:min(92vw,900px); max-width:900px; max-height:90vh;
      border:1px solid var(--line); border-radius:9px; padding:14px;
      color:var(--vscode-foreground); background:var(--panel);
    }
    dialog::backdrop { background:#000a; }
    .canvas-wrap { display:grid; place-items:center; max-height:62vh; overflow:auto; margin:10px 0; background:#111; }
    canvas { max-width:100%; max-height:60vh; touch-action:none; cursor:crosshair; }
    .dialog-actions { display:flex; justify-content:flex-end; gap:8px; margin-top:9px; }
    .annotation-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:7px; }
    .annotation-toolbar label { color:var(--muted); }
    .annotation-toolbar select, .annotation-toolbar input { width:auto; min-width:105px; }
    .annotation-toolbar input[type="text"] { flex:1; min-width:180px; }
    .privacy { border-left:2px solid var(--warn); padding:7px 9px; background:#f6c1770d; }
    .session-form { display:grid; gap:12px; }
    .storage-picker { display:flex; gap:8px; align-items:center; }
    .storage-picker .path { flex:1; }
    .storage-picker button { flex:0 0 auto; }
    @media (max-width:640px) {
      body { padding:12px 8px; }
      .workspace-shell { grid-template-columns:112px minmax(0,1fr); gap:10px; }
      .tabs { padding-right:6px; }
      .tab { padding:7px 6px; font-size:11px; }
    }
  </style>
</head>
<body>
  <header class="brand">
    <div class="brand-mark">E</div>
    <div><h1>Explora - Exploratory Testing Assistant</h1><div class="eyebrow">A session-centric tool that assist in manual exploratory testing</div></div>
  </header>
  <div class="workspace-shell">
    <nav class="tabs" id="tabs" aria-label="Explora navigation">
      <button class="tab active" data-page="session">Session</button>
      <button class="tab" data-page="capture">Capture</button>
      <button class="tab" data-page="notes">Notes</button>
      <button class="tab" data-page="network">Network</button>
      <button class="tab" data-page="console">Console</button>
      <button class="tab" data-page="performance">Performance</button>
      <button class="tab" data-page="reports">Reports</button>
      <button class="tab" data-page="settings">Settings</button>
      <button class="tab" data-page="logs">Logs</button>
    </nav>
    <main class="content" id="content"></main>
  </div>
  <dialog id="capture-dialog">
    <div class="card-head"><div><h2>Screenshot annotation</h2><p>Draw on the saved screenshot. This updates its image in the session.</p></div><button data-action="close-capture">Close</button></div>
    <div class="annotation-toolbar">
      <label for="annotation-tool">Tool</label>
      <select id="annotation-tool">
        <option value="rectangle">Rectangle</option>
        <option value="arrow">Arrow</option>
        <option value="pen">Pen</option>
        <option value="text">Text</option>
      </select>
      <label for="annotation-color">Color</label>
      <select id="annotation-color">
        <option value="#ff0000">Red</option>
        <option value="#000000">Black</option>
        <option value="#0000ff">Blue</option>
      </select>
      <input id="annotation-text" type="text" placeholder="Text to place on screenshot" aria-label="Annotation text">
    </div>
    <div class="canvas-wrap"><canvas id="capture-canvas"></canvas></div>
    <div class="dialog-actions"><button data-action="close-capture">Cancel</button><button class="primary" data-action="save-capture">Save annotation</button></div>
  </dialog>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const content = document.getElementById('content');
    let state = { recordingEnabled: false, chromeRunning: false, chromeCaptureRunning: false, screenshotUris: {}, logs: [] };
    let annotationScreenshotId;
    let currentPage = 'session';
    let sessionDraft = { name: '', url: '' };
    let drawing = false;
    let drawingStart;
    let drawingSnapshot;
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
    const post = (type, extra = {}) => vscode.postMessage({ type, ...extra });
    const dateTime = (value) => new Date(value).toLocaleString();
    const eventRows = (events) => [...(events || [])].sort((a,b) => b.timestamp.localeCompare(a.timestamp)).map((event) =>
      '<div class="event ' + escapeHtml(event.type) + '">' +
      '<div class="card-head"><span class="event-title">' + escapeHtml(event.title) + '</span><span class="event-time">' + escapeHtml(dateTime(event.timestamp)) + '</span></div>' +
      (event.detail ? '<div class="event-detail">' + escapeHtml(event.detail) + '</div>' : '') + '</div>'
    ).join('');
    const empty = (message) => '<div class="empty">' + escapeHtml(message) + '</div>';

    function render() {
      document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active',
        tab.dataset.page === (currentPage === 'sessionSetup' ? 'session' : currentPage)));
      const session = state.session;
      if (currentPage === 'session') {
        content.innerHTML = sessionPage(session);
      } else if (currentPage === 'sessionSetup') {
        content.innerHTML = sessionSetupPage();
        updateSessionStartButton();
      } else if (currentPage === 'capture') {
        content.innerHTML = capturePage(session);
      } else if (currentPage === 'notes') {
        content.innerHTML = notesPage(session);
      } else if (currentPage === 'network') {
        content.innerHTML = networkPage(session);
      } else if (currentPage === 'console') {
        content.innerHTML = consolePage(session);
      } else if (currentPage === 'performance') {
        content.innerHTML = performancePage(session);
      } else if (currentPage === 'reports') {
        content.innerHTML = reportsPage(session);
      } else if (currentPage === 'logs') {
        content.innerHTML = logsPage();
      } else {
        content.innerHTML = settingsPage(session);
      }
    }

    function sessionPage(session) {
      const status = session ? session.status : 'not started';
      const active = session && session.status !== 'finished';
      const events = session ? session.events : [];
      const network = events.filter((event) => event.type === 'network');
      const consoleErrors = events.filter((event) => event.type === 'console' &&
        (event.data?.level === 'error' || /error|exception/i.test(event.title))).length;
      const requestIssues = events.filter((event) =>
        event.type === 'network' &&
        (Boolean(event.data?.error) || Number(event.data?.status) >= 400)
      );
      const slowOperations = events.filter((event) =>
        (event.type === 'performance' && Number(event.data?.durationMs) >= 2500) ||
        (event.type === 'network' &&
          (event.data?.resourceType === 'XHR' || event.data?.resourceType === 'Fetch') &&
          Number(event.data?.durationMs) >= 1000)
      );
      const controls = active
        ? '<div class="toolbar">' +
          '<button data-action="pause" ' + (session.status !== 'running' ? 'disabled' : '') + '>Pause</button>' +
          '<button data-action="resume" ' + (session.status !== 'paused' ? 'disabled' : '') + '>Resume</button>' +
          '<button class="danger" data-action="finish">Finish</button></div>'
        : '<div class="toolbar"><button class="primary" data-action="begin-session">Start Session</button>' +
          '<button disabled>Pause</button><button class="danger" disabled>Finish</button></div>';
      return '<section class="card"><div class="card-head"><div><div class="eyebrow">Current session</div><h2>' +
        escapeHtml(active ? session.name : session ? 'Previous session' : 'Ready to explore') + '</h2></div>' +
        '<span class="status"><i class="dot ' + escapeHtml(status) + '"></i>' + escapeHtml(status) + '</span></div>' +
        (session ? '<p>' + escapeHtml(session.name) + ' · Started ' + escapeHtml(dateTime(session.createdAt)) + '</p>' : '<p>Start a session to record observations and evidence in a shared timeline.</p>') +
        controls +
        (session?.initialUrl ? '<p class="path">URL: ' + escapeHtml(session.initialUrl) + '</p>' : '') +
        '</section>' +
        (session ? '<section class="card"><h3>Session summary</h3><div class="metrics-grid">' +
          dashboardMetric(new Date(session.createdAt).toLocaleDateString(), 'Session date') +
          dashboardMetric(formatClock(session.createdAt), 'Start time') +
          dashboardMetric(session.status === 'finished' ? formatClock(session.finishedAt || session.updatedAt) : 'In progress', 'End time') +
          dashboardMetric(formatDuration(activeDurationMs(session)), 'Total session time') +
          '</div><h3>Major performance / request issues</h3>' +
          (requestIssues.length || slowOperations.length
            ? '<ul>' +
              requestIssues.slice(0, 5).map((event) => '<li>' + escapeHtml(event.title + (event.detail ? ' — ' + event.detail : '')) + '</li>').join('') +
              slowOperations.slice(0, 5).map((event) => '<li>' + escapeHtml(event.title + (event.detail ? ' — ' + event.detail : '')) + '</li>').join('') +
              '</ul>'
            : '<p>No major performance or request issues identified.</p>') +
          '</section>' : '') +
        '<section class="card"><h3>Session dashboard</h3><div class="metrics-grid">' +
        dashboardMetric(session ? session.screenshots.length : 0, 'Screenshots captured') +
        dashboardMetric(consoleErrors, 'Console errors') +
        dashboardMetric(network.length + ' / ' + network.filter((event) => Number.isFinite(Number(event.data?.status))).length, 'Requests sent / received') +
        dashboardMetric(session ? session.notes.length : 0, 'Notes saved') +
        '</div></section>' +
        '<section class="card"><h3>Screenshots (' + (session ? session.screenshots.length : 0) + ')</h3>' +
        screenshotGrid(session) +
        '</section>' +
        (active ? '<section class="card"><h3>Quick actions</h3><div class="toolbar"><button data-page="notes">Add note</button><button data-page="capture">Capture screenshot</button></div></section>' : '') +
        '<details class="card"><summary>Session timeline <span class="small">(' + events.length + ' activities)</span></summary>' +
        (session && events.length ? '<div class="timeline">' + eventRows(events) + '</div>' : empty('Your testing activity will appear here.')) +
        '</details>';
    }

    function dashboardMetric(value, label) {
      return '<div class="dashboard-metric"><div class="metric-value">' + escapeHtml(value) + '</div><div class="small">' + escapeHtml(label) + '</div></div>';
    }

    function formatClock(value) {
      return new Date(value).toLocaleTimeString('en-GB', { hour12: false }).replace(/:/g, '_');
    }

    function formatDuration(milliseconds) {
      const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
      const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
      const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
      const seconds = String(totalSeconds % 60).padStart(2, '0');
      return hours + '_' + minutes + '_' + seconds;
    }

    function activeDurationMs(session) {
      const events = [...session.events].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      let activeSince = session.createdAt;
      let total = 0;
      for (const event of events) {
        if (event.type !== 'session') continue;
        if (['Session paused', 'Session restored', 'Session finished'].includes(event.title)) {
          if (activeSince) total += Math.max(0, new Date(event.timestamp) - new Date(activeSince));
          activeSince = undefined;
        } else if (event.title === 'Session resumed') {
          activeSince = event.timestamp;
        }
      }
      if (activeSince && session.status !== 'finished') {
        total += Math.max(0, Date.now() - new Date(activeSince));
      }
      return total;
    }

    function sessionSetupPage() {
      const canStart = Boolean(state.captureFolder && sessionDraft.name.trim() && validBrowserUrl(sessionDraft.url));
      return '<section class="card"><div class="card-head"><div><div class="eyebrow">New session</div><h2>Session setup</h2></div><button data-action="cancel-session-setup">Back</button></div>' +
        '<p>Set the session name, evidence location, and page to open in Chrome.</p>' +
        '<div class="session-form">' +
        '<label for="session-name">Session name</label><input id="session-name" value="' + escapeHtml(sessionDraft.name) + '" placeholder="Enter session name" required>' +
        '<label>Storage path</label><div class="storage-picker"><span class="path">' + escapeHtml(state.captureFolder || 'No storage folder selected') + '</span><button data-action="choose-folder">Choose folder</button></div>' +
        '<label for="session-url">URL to navigate</label><input id="session-url" value="' + escapeHtml(sessionDraft.url) + '" placeholder="https://example.com or localhost:3000" required>' +
        '<div class="toolbar"><button class="primary" id="create-session-button" data-action="create-session" ' + (!canStart ? 'disabled' : '') + '>Start Session</button></div>' +
        '</div></section>';
    }

    function capturePage(session) {
      const active = session && session.status !== 'finished';
      return '<section class="card"><h2>Capture evidence</h2><p>Capture saves the current Chrome tab immediately with a date-and-time filename. Select a thumbnail to annotate it.</p>' +
        '<div class="toolbar"><button class="primary" data-action="screenshot" ' + (!active || !state.chromeRunning ? 'disabled' : '') + '>Capture Screenshot</button>' +
        '</div>' +
        (!state.chromeRunning ? '<p>Start a session to launch its Chrome browser before capturing screenshots.</p>' : '') +
        '</section><section class="card"><h3>Screenshots (' + (session ? session.screenshots.length : 0) + ')</h3>' +
        screenshotGrid(session) +
        '</section>';
    }

    function screenshotGrid(session) {
      const screenshots = session ? [...session.screenshots].sort((a, b) => b.timestamp.localeCompare(a.timestamp)) : [];
      if (!screenshots.length) return empty('Screenshots captured in this session will appear here.');
      return '<div class="screenshot-grid">' + screenshots.map((screenshot) => {
        const uri = state.screenshotUris[screenshot.id];
        return '<article class="screenshot-card">' +
          (uri ? '<img src="' + escapeHtml(uri) + '" alt="Screenshot ' + escapeHtml(screenshot.filename) + '">' : '<div class="empty">Preview unavailable</div>') +
          '<div class="path">' + escapeHtml(screenshot.filename.split('/').pop()) + '</div>' +
          '<div class="event-time">' + escapeHtml(dateTime(screenshot.timestamp)) + '</div>' +
          '<div class="toolbar"><button data-action="annotate-screenshot" data-screenshot-id="' + escapeHtml(screenshot.id) + '" ' + (!uri || session.status === 'finished' ? 'disabled' : '') + '>Annotate</button></div>' +
          '</article>';
      }).join('') + '</div>';
    }

    function notesPage(session) {
      if (!session) return empty('Start a session to collect notes.');
      const notes = [...session.notes].sort((a,b) => b.timestamp.localeCompare(a.timestamp));
      const noteForm = session.status === 'finished'
        ? '<section class="card"><h2>Notes</h2><p>This session is finished; notes are read-only.</p></section>'
        : '<section class="card"><h2>Add note</h2><label for="note-type">Type</label><select id="note-type"><option value="observation">Observation</option><option value="bug">Bug</option><option value="question">Question</option></select>' +
        '<label for="note-screenshot">Attach screenshot</label><select id="note-screenshot"><option value="">No screenshot</option>' +
        session.screenshots.map((screenshot) => '<option value="' + escapeHtml(screenshot.id) + '">' + escapeHtml(screenshot.filename.split('/').pop()) + '</option>').join('') +
        '</select><textarea id="page-note" placeholder="Describe the observation, bug, or question..." required></textarea><div class="toolbar"><button class="primary" data-action="add-note">Save note</button></div></section>';
      return noteForm +
        '<section class="card"><h3>' + notes.length + ' notes</h3>' +
        (notes.length ? notes.map((note) => {
          const screenshot = session.screenshots.find((item) => item.id === note.screenshotId);
          const uri = screenshot ? state.screenshotUris[screenshot.id] : undefined;
          return '<div class="note"><span class="badge">' + escapeHtml(note.type || 'observation') + '</span><div class="event-time">' + escapeHtml(dateTime(note.timestamp)) + '</div><div>' + escapeHtml(note.text) + '</div>' +
            (screenshot ? '<p>Attached: ' + escapeHtml(screenshot.filename.split('/').pop()) + '</p>' + (uri ? '<img class="note-image" src="' + escapeHtml(uri) + '" alt="Attached screenshot">' : '') : '') +
            '</div>';
        }).join('') : empty('Notes you add during this session appear here.')) +
        '</section>';
    }

    function networkPage(session) {
      const events = session ? session.events.filter((event) => event.type === 'network') : [];
      return '<section class="card"><div class="card-head"><div><h2>Browser monitoring</h2><p>Capture request method, route, status, and elapsed time from the Playwright-controlled Chrome tab.</p></div>' +
        '<label class="toggle"><input id="network-toggle" type="checkbox" ' + (state.chromeCaptureRunning ? 'checked' : '') + ' ' + (!session || session.status !== 'running' || !state.chromeRunning ? 'disabled' : '') + '> <span>' + (state.chromeCaptureRunning ? 'On' : 'Off') + '</span></label></div>' +
        (!state.chromeRunning
          ? '<p>Launch Chrome from the Session tab to begin testing in a dedicated browser window.</p><button data-action="launch-chrome" ' + (!session || session.status !== 'running' ? 'disabled' : '') + '>Launch Chrome</button>'
          : '<p class="privacy">Monitoring is connected directly to this session\\'s Chrome tab. Request and response bodies and headers are not recorded.</p>') +
        '</section><section class="card"><h3>Requests (' + events.length + ')</h3>' +
        (events.length ? '<div class="timeline">' + eventRows(events) + '</div>' : empty('No browser requests captured yet.')) + '</section>';
    }

    function consolePage(session) {
      const events = session ? session.events.filter((event) => event.type === 'console') : [];
      return '<section class="card"><h2>Chrome console</h2><p>JavaScript errors and warnings from the session Chrome tab.</p></section>' +
        '<section class="card"><h3>' + events.length + ' messages</h3>' +
        (events.length ? '<div class="timeline">' + eventRows(events) + '</div>' : empty('No browser console messages captured.')) + '</section>';
    }

    function performancePage(session) {
      const events = session ? session.events.filter((event) =>
        event.type === 'performance' || (
          event.type === 'network' &&
          (event.data?.resourceType === 'XHR' || event.data?.resourceType === 'Fetch')
        ) || event.type === 'interaction'
      ).sort((a, b) => b.timestamp.localeCompare(a.timestamp)) : [];
      const metrics = events.filter((event) => event.type !== 'interaction');
      const interactions = events.filter((event) => event.type === 'interaction');
      return '<section class="card"><h2>Performance metrics</h2><p>Page-load time and captured API request durations, methods, and response status codes. GET/HEAD requests are shown as retrieval; other methods are shown as submit/update. User activity logs the interaction and field label, never field values.</p></section>' +
        '<section class="card"><h3>Pages and API activity (' + metrics.length + ')</h3>' +
        (metrics.length ? metrics.map((event) => {
          const method = event.data?.method;
          const kind = event.type === 'performance' ? 'Page load' :
            (method === 'GET' || method === 'HEAD' ? 'Data retrieval' : 'Data submit/update');
          const status = event.data?.status;
          return '<div class="metric"><div class="card-head"><span class="event-title">' + escapeHtml(event.data?.url || event.title) + '</span><span class="badge">' +
            escapeHtml(event.type === 'performance' ? kind : kind + ' · ' + (method || 'API') + (status === undefined ? ' · no response status' : ' · ' + status)) +
            '</span></div><div>' + escapeHtml(event.data?.durationMs ?? event.detail ?? '') + (typeof event.data?.durationMs === 'number' ? ' ms' : '') + '</div><div class="event-time">' + escapeHtml(dateTime(event.timestamp)) + '</div></div>';
        }).join('') : empty('Page loads and API timings will appear here when browser monitoring is enabled.')) +
        '</section><section class="card"><h3>User interactions (' + interactions.length + ')</h3>' +
        (interactions.length ? interactions.map((event) =>
          '<div class="metric"><div class="card-head"><span class="event-title">' + escapeHtml(event.data?.fieldName || 'Unknown field') + '</span><span class="badge">' + escapeHtml(event.data?.interactionType || event.title) + '</span></div>' +
          '<div class="event-time">' + escapeHtml(dateTime(event.timestamp)) + (event.detail ? ' · ' + escapeHtml(event.detail) : '') + '</div></div>'
        ).join('') : empty('Clicks and keyboard activity on browser fields will appear here while monitoring is enabled.')) +
        '</section>';
    }

    function reportsPage(session) {
      const finished = session && session.status === 'finished';
      return '<section class="card"><h2>Session report</h2><p>Export the complete session timeline, notes, browser diagnostics, performance events, and annotated screenshots as a ZIP.</p>' +
        '<div class="toolbar"><button class="primary" data-action="export-zip" ' + (!finished ? 'disabled' : '') + '>Export session ZIP</button>' +
        '<button data-action="export-report" ' + (!session ? 'disabled' : '') + '>Save bug report</button>' +
        '<button data-action="export-notes-docx" ' + (!session ? 'disabled' : '') + '>Export Notes DOCX</button></div>' +
        (!finished && session ? '<p>Finish the session to enable ZIP export.</p>' : '') + '</section>' +
        (session ? '<section class="card"><h3>Included evidence</h3><p>' + session.screenshots.length + ' screenshots · ' + session.recordings.length + ' recordings · ' + session.notes.length + ' notes · ' + session.events.length + ' timeline events</p></section>' : '');
    }

    function settingsPage(session) {
      return '<section class="card"><h2>Storage</h2><p>Choose a parent folder. Each session gets a directory named exactly after its session name, with screenshots and a session.json timeline.</p>' +
        '<p class="path">' + escapeHtml(state.captureFolder || 'No folder selected') + '</p><div class="toolbar"><button data-action="choose-folder">Choose storage folder</button></div></section>' +
        '<section class="card"><h2>Screen recording</h2><label class="toggle"><input id="recording-enabled" type="checkbox" ' + (state.recordingEnabled ? 'checked' : '') + ' ' + (session && session.status !== 'finished' ? 'disabled' : '') + '> <span>Allow screen recording during sessions</span></label><p>When enabled, Playwright records the session Chrome tab automatically from session start until Finish. The recording is saved with the session and included in its export. This preference applies to the next session.</p></section>' +
        '<section class="card"><h2>Privacy & browser monitoring</h2><div class="privacy">Monitoring can be toggled in Network. Explora records request routes (without query strings), methods, status, timing, page-load timing, clicks and keyboard/input activity with field labels from the launched Chrome tab. Field values, request/response bodies, and headers are not collected. Console messages may contain app data.</div></section>' +
        '<section class="card"><h2>Shortcut</h2><p><code>⌘⌥S</code> / <code>Ctrl+Alt+S</code> captures a screenshot while a session is active.</p></section>';
    }

    function logsPage() {
      const logs = [...(state.logs || [])].reverse();
      return '<section class="card"><div class="card-head"><div><h2>Explora extension logs</h2><p>Recent session, Chrome installation, recording, and extension errors. The last 300 entries are retained.</p></div><button data-action="clear-logs" ' + (!logs.length ? 'disabled' : '') + '>Clear logs</button></div></section>' +
        '<section class="card"><h3>' + logs.length + ' log entries</h3>' +
        (logs.length ? logs.map((entry) =>
          '<div class="event log-' + escapeHtml(entry.level) + '"><div class="card-head"><span class="badge">' + escapeHtml(entry.level.toUpperCase()) + '</span><span class="event-time">' + escapeHtml(dateTime(entry.timestamp)) + '</span></div><div class="event-detail">' + escapeHtml(entry.message) + '</div></div>'
        ).join('') : empty('Explora extension logs will appear here.')) + '</section>';
    }

    document.getElementById('tabs').addEventListener('click', (event) => {
      const tab = event.target.closest('[data-page]');
      if (!tab) return;
      currentPage = tab.dataset.page;
      render();
    });

    document.body.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) {
        const pageButton = event.target.closest('[data-page]');
        if (pageButton && !pageButton.closest('#tabs')) {
          currentPage = pageButton.dataset.page;
          render();
        }
        return;
      }
      const action = button.dataset.action;
      if (action === 'begin-session') {
        sessionDraft = { name: '', url: '' };
        currentPage = 'sessionSetup';
        render();
      } else if (action === 'cancel-session-setup') {
        currentPage = 'session';
        render();
      } else if (action === 'create-session') {
        sessionDraft.name = document.getElementById('session-name')?.value || '';
        sessionDraft.url = document.getElementById('session-url')?.value || '';
        if (state.captureFolder && sessionDraft.name.trim() && validBrowserUrl(sessionDraft.url)) {
          post('createSession', { name: sessionDraft.name.trim(), url: sessionDraft.url.trim() });
        }
      } else if (action === 'choose-folder') {
        post('chooseFolder');
      } else if (action === 'launch-chrome') {
        post('launchChrome');
      } else if (action === 'close-chrome') {
        post('closeChrome');
      } else if (action === 'pause' || action === 'resume' || action === 'finish') {
        post(action);
      } else if (action === 'screenshot') {
        post('captureScreenshot');
      } else if (action === 'add-note') {
        const input = document.getElementById('page-note');
        if (input?.value.trim()) {
          const screenshotId = document.getElementById('note-screenshot').value;
          post('addNote', {
            text: input.value,
            noteType: document.getElementById('note-type').value,
            screenshotId: screenshotId || undefined
          });
        }
      } else if (action === 'export-zip' || action === 'export-report' || action === 'export-notes-docx') {
        post(action === 'export-zip' ? 'exportSession' : action === 'export-notes-docx' ? 'exportNotesDocx' : 'exportReport');
      } else if (action === 'annotate-screenshot') {
        openScreenshotAnnotation(button.dataset.screenshotId);
      } else if (action === 'close-capture') {
        document.getElementById('capture-dialog').close();
      } else if (action === 'save-capture') {
        const canvas = document.getElementById('capture-canvas');
        post('saveScreenshot', {
          screenshotId: annotationScreenshotId,
          dataUrl: canvas.toDataURL('image/png'),
        });
        document.getElementById('capture-dialog').close();
      } else if (action === 'clear-logs') {
        post('clearLogs');
      }
    });

    document.body.addEventListener('input', (event) => {
      if (event.target.id === 'session-name') {
        sessionDraft.name = event.target.value;
        updateSessionStartButton();
      } else if (event.target.id === 'session-url') {
        sessionDraft.url = event.target.value;
        updateSessionStartButton();
      }
    });

    document.body.addEventListener('change', (event) => {
      if (event.target.id === 'network-toggle') {
        post('toggleNetworkCapture', { enabled: event.target.checked });
      } else if (event.target.id === 'recording-enabled') {
        post('toggleRecording', { enabled: event.target.checked });
      }
    });

    function validBrowserUrl(value) {
      try {
        const normalized = value.toLowerCase();
        const url = new URL(
          normalized.startsWith('http://') || normalized.startsWith('https://')
            ? value
            : 'https://' + value
        );
        return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
      } catch {
        return false;
      }
    }

    function updateSessionStartButton() {
      const button = document.getElementById('create-session-button');
      if (button) {
        button.disabled = !(state.captureFolder && sessionDraft.name.trim() && validBrowserUrl(sessionDraft.url));
      }
    }

    function openScreenshotAnnotation(screenshotId) {
      const uri = state.screenshotUris[screenshotId];
      if (!uri) {
        post('captureError', { message: 'The screenshot preview is unavailable.' });
        return;
      }
      const image = new Image();
      image.addEventListener('load', () => {
        const canvas = document.getElementById('capture-canvas');
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d').drawImage(image, 0, 0);
        document.getElementById('annotation-tool').value = 'rectangle';
        document.getElementById('annotation-color').value = '#ff0000';
        document.getElementById('annotation-text').value = '';
        annotationScreenshotId = screenshotId;
        document.getElementById('capture-dialog').showModal();
      }, { once: true });
      image.addEventListener('error', () => {
        post('captureError', { message: 'Could not load the saved screenshot for annotation.' });
      }, { once: true });
      image.src = uri;
    }

    const canvas = document.getElementById('capture-canvas');
    canvas.addEventListener('pointerdown', (event) => {
      const ctx = canvas.getContext('2d');
      const point = canvasPoint(event, canvas);
      const tool = document.getElementById('annotation-tool').value;
      ctx.strokeStyle = document.getElementById('annotation-color').value;
      ctx.fillStyle = document.getElementById('annotation-color').value;
      ctx.lineWidth = Math.max(4, canvas.width / 280);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (tool === 'text') {
        const text = document.getElementById('annotation-text').value.trim();
        if (!text) {
          post('captureError', { message: 'Enter annotation text before placing it.' });
          return;
        }
        ctx.font = 'bold ' + Math.max(20, canvas.width / 45) + 'px sans-serif';
        ctx.textBaseline = 'top';
        text.split(String.fromCharCode(10)).forEach((line, index) => {
          ctx.fillText(line, point.x, point.y + index * Math.max(24, canvas.width / 40));
        });
        return;
      }

      drawing = true;
      drawingStart = point;
      drawingSnapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      if (tool === 'pen') {
        canvas.setPointerCapture(event.pointerId);
      } else {
        canvas.setPointerCapture(event.pointerId);
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!drawing) return;
      const ctx = canvas.getContext('2d');
      const point = canvasPoint(event, canvas);
      const tool = document.getElementById('annotation-tool').value;
      if (tool === 'pen') {
        ctx.lineTo(point.x, point.y);
        ctx.stroke();
        return;
      }
      ctx.putImageData(drawingSnapshot, 0, 0);
      if (tool === 'rectangle') {
        ctx.strokeRect(drawingStart.x, drawingStart.y, point.x - drawingStart.x, point.y - drawingStart.y);
      } else if (tool === 'arrow') {
        drawArrow(ctx, drawingStart, point);
      }
    });
    canvas.addEventListener('pointerup', () => {
      drawing = false;
      drawingSnapshot = undefined;
    });
    canvas.addEventListener('pointercancel', () => {
      drawing = false;
      drawingSnapshot = undefined;
    });
    function drawArrow(ctx, start, end) {
      const angle = Math.atan2(end.y - start.y, end.x - start.x);
      const headLength = Math.max(14, canvas.width / 65);
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.lineTo(end.x - headLength * Math.cos(angle - Math.PI / 6), end.y - headLength * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(end.x, end.y);
      ctx.lineTo(end.x - headLength * Math.cos(angle + Math.PI / 6), end.y - headLength * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
    function canvasPoint(event, element) {
      const bounds = element.getBoundingClientRect();
      return {
        x: (event.clientX - bounds.left) * element.width / bounds.width,
        y: (event.clientY - bounds.top) * element.height / bounds.height
      };
    }

    window.addEventListener('message', (event) => {
      if (event.data.type === 'state') {
        state = event.data.state;
        if (currentPage === 'sessionSetup' && state.session && state.session.status === 'running') {
          currentPage = 'session';
        }
        render();
      } else if (event.data.type === 'capture') {
        post('captureScreenshot');
      } else if (event.data.type === 'showSessionSetup') {
        currentPage = 'sessionSetup';
        render();
      } else if (event.data.type === 'error') {
        window.alert(event.data.message);
      }
    });
    post('ready');
  </script>
</body>
</html>`;
}
