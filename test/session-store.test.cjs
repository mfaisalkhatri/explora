const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { SessionStore } = require("../dist/sessionStore.js");

const onePixelPng =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Yl8AAAAASUVORK5CYII=";

test("session evidence is persisted and an unfinished session restores paused", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "explora-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const context = { globalStorageUri: { fsPath: path.join(root, "storage") } };
  const store = new SessionStore(context);
  await store.initialize();
  assert.equal(store.isRecordingEnabled(), false);
  await store.setRecordingEnabled(true);
  await store.setCaptureFolder(path.join(root, "captures"));

  const session = await store.startSession("Checkout exploration");
  assert.equal(path.basename(session.folderPath), "Checkout exploration");
  assert.equal(session.recordingEnabled, true);
  await assert.rejects(
    store.startSession("Another session"),
    /Finish the current session/,
  );
  await store.setNetworkCaptureEnabled(true);
  await store.recordBrowserEvent({
    type: "network",
    timestamp: new Date().toISOString(),
    title: "POST /checkout · 201",
    detail: "1300 ms",
    data: { method: "POST", url: "/checkout", status: 201, durationMs: 1300 },
  });
  const screenshot = await store.saveScreenshot(onePixelPng);
  const note = await store.addNote(
    "Checkout confirmation is clipped.",
    "bug",
    screenshot.id,
  );
  const secondScreenshot = await store.saveScreenshot(onePixelPng);
  await store.saveRecording("data:video/webm;base64,dGVzdA==", 2_500);

  assert.equal(note.screenshotId, screenshot.id);
  assert.equal(note.type, "bug");
  assert.notEqual(screenshot.filename, secondScreenshot.filename);
  assert.match(
    path.basename(screenshot.filename),
    /^\d{2}_\d{2}_\d{4}_\d{2}_\d{2}_\d{2}(?:_\d{2})?\.png$/,
  );
  assert.equal(
    store.getSession().events.some((event) => event.type === "network"),
    true,
  );
  assert.equal(
    await fs
      .readFile(path.join(session.folderPath, screenshot.filename))
      .then((file) => file[0]),
    137,
  );
  assert.equal(store.getSession().recordings.length, 1);

  const restored = new SessionStore(context);
  await restored.initialize();
  assert.equal(restored.isRecordingEnabled(), true);
  assert.equal(restored.getSession().status, "paused");
  assert.equal(restored.getSession().networkCaptureEnabled, false);
  assert.equal(restored.getSession().screenshots.length, 2);
  assert.equal(restored.getSession().recordings.length, 1);
  assert.equal(restored.getSession().notes[0].type, "bug");
  assert.equal(restored.getSession().notes[0].screenshotId, screenshot.id);
  assert.equal(restored.getSession().events.at(-1).title, "Session restored");
});

test("session folders use the exact session name and reject path traversal or collisions", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "explora-folder-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const context = { globalStorageUri: { fsPath: path.join(root, "storage") } };
  const store = new SessionStore(context);
  await store.initialize();
  await store.setCaptureFolder(path.join(root, "captures"));

  const session = await store.startSession("Checkout exploration");
  assert.equal(path.basename(session.folderPath), session.name);
  await store.setStatus("finished");
  await assert.rejects(
    store.startSession("Checkout exploration"),
    /already exists/,
  );
  await assert.rejects(
    store.startSession("../outside"),
    /without path separators/,
  );
  assert.equal(
    await fs
      .access(path.join(session.folderPath, "session.json"))
      .then(() => true),
    true,
  );
  await assert.rejects(fs.access(path.join(root, "outside")));
});

test("Playwright recordings are copied into session evidence and the temporary video is removed", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "explora-video-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const context = { globalStorageUri: { fsPath: path.join(root, "storage") } };
  const store = new SessionStore(context);
  await store.initialize();
  await store.setCaptureFolder(path.join(root, "captures"));
  const session = await store.startSession("Video capture");
  const temporaryDirectory = path.join(session.folderPath, "recordings");
  const temporaryVideo = path.join(temporaryDirectory, "playwright-uuid.webm");
  await fs.mkdir(temporaryDirectory);
  await fs.writeFile(temporaryVideo, Buffer.from("playwright video"));

  await store.saveRecordingFile(temporaryVideo, 1_200);

  const recording = store.getSession().recordings[0];
  assert.equal(recording.durationMs, 1_200);
  assert.equal(path.basename(recording.filename), "recording-001.webm");
  assert.deepEqual(
    await fs.readFile(path.join(session.folderPath, recording.filename)),
    Buffer.from("playwright video"),
  );
  await assert.rejects(fs.access(temporaryVideo));
});
