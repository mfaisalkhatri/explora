const assert = require("node:assert/strict");
const test = require("node:test");
const { renderWorkspace } = require("../dist/webview.js");

test("generated workspace webview script is valid JavaScript", () => {
  const html = renderWorkspace({ cspSource: "vscode-resource:" }, "test-nonce");
  const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.doesNotThrow(() => new Function(script));
});

test("workspace provides the session setup flow and Chrome screenshot handoff", () => {
  const html = renderWorkspace({ cspSource: "vscode-resource:" }, "test-nonce");
  const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];

  assert.match(html, /aria-label="Explora navigation"/);
  assert.match(html, />Capture<\/button>/);
  assert.match(script, /data-action="begin-session"/);
  assert.match(script, /data-action="create-session"/);
  assert.match(
    script,
    /post\('createSession', \{ name: sessionDraft\.name\.trim\(\), url: sessionDraft\.url\.trim\(\) \}\)/,
  );
  assert.match(
    script,
    /currentPage === 'sessionSetup' && state\.session && state\.session\.status === 'running'/,
  );
  assert.match(script, /post\('captureScreenshot'\)/);
  assert.match(script, /Capture Screenshot/);
  assert.match(html, /placeholder="Enter session name"/);
  assert.match(script, /state\.screenshotUris\[screenshot\.id\]/);
  assert.match(script, /data-action="annotate-screenshot"/);
  assert.doesNotMatch(script, /function captureScreen\(/);
  assert.match(html, /<option value="rectangle">Rectangle<\/option>/);
  assert.match(html, /<option value="arrow">Arrow<\/option>/);
  assert.match(html, /<option value="pen">Pen<\/option>/);
  assert.match(html, /<option value="text">Text<\/option>/);
  assert.match(html, /<option value="#ff0000">Red<\/option>/);
  assert.match(html, /<option value="#000000">Black<\/option>/);
  assert.match(html, /<option value="#0000ff">Blue<\/option>/);
});

test("workspace exposes the requested dashboard, typed notes, and finished-only ZIP export", () => {
  const html = renderWorkspace({ cspSource: "vscode-resource:" }, "test-nonce");
  const script = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)?.[1];

  assert.match(script, /<details class="card"><summary>Session timeline/);
  assert.match(script, /Screenshots captured/);
  assert.match(script, /Console errors/);
  assert.match(script, /Requests sent \/ received/);
  assert.match(script, /value="observation"/);
  assert.match(script, /value="bug"/);
  assert.match(script, /value="question"/);
  assert.match(script, /data-action="export-notes-docx"/);
  assert.match(script, /session\.status === 'finished'/);
  assert.match(script, /Session summary/);
  assert.match(script, /activeDurationMs\(session\)/);
  assert.match(script, /User interactions/);
  assert.match(script, /formatClock\(session\.createdAt\)/);
  assert.match(html, /Playwright records the session Chrome tab automatically/);
  assert.match(html, /data-page="logs"/);
  assert.match(script, /function logsPage\(\)/);
  assert.match(script, /post\('clearLogs'\)/);
  assert.doesNotMatch(html, /getDisplayMedia|MediaRecorder|chromeExecutable/);
  assert.doesNotMatch(script, /data-action="start-recording"|Record screen/);
});
