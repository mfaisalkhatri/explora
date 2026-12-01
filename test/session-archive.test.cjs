const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { unzipSync } = require("fflate");
const { createSessionArchive } = require("../dist/sessionArchive.js");

const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Yl8AAAAASUVORK5CYII=",
  "base64",
);

test("session ZIP includes session, API transactions, timeline, and notes DOCX", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "explora-archive-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "screenshots"));
  await fs.writeFile(
    path.join(root, "screenshots", "capture.png"),
    onePixelPng,
  );
  const session = {
    id: "session-id",
    name: "Checkout exploration",
    createdAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:03:00.000Z",
    status: "finished",
    folderPath: root,
    networkCaptureEnabled: false,
    notes: [
      {
        id: "note-id",
        timestamp: "2026-01-01T10:02:00.000Z",
        type: "observation",
        text: "Checkout loaded",
        screenshotId: "screenshot-id",
      },
    ],
    screenshots: [
      {
        id: "screenshot-id",
        timestamp: "2026-01-01T10:01:00.000Z",
        filename: "screenshots/capture.png",
      },
    ],
    recordings: [],
    events: [
      {
        id: "api-event",
        timestamp: "2026-01-01T10:02:00.000Z",
        type: "network",
        title: "GET /api/checkout · 200",
        data: {
          method: "GET",
          url: "/api/checkout",
          status: 200,
          durationMs: 125,
          resourceType: "XHR",
        },
      },
      {
        id: "image-event",
        timestamp: "2026-01-01T10:00:00.000Z",
        type: "network",
        title: "GET /hero.png · 200",
        data: {
          method: "GET",
          url: "/hero.png",
          status: 200,
          durationMs: 25,
          resourceType: "Image",
        },
      },
      {
        id: "playwright-fetch-event",
        timestamp: "2026-01-01T10:02:30.000Z",
        type: "network",
        title: "POST /api/order · 201",
        data: {
          method: "POST",
          url: "/api/order",
          status: 201,
          durationMs: 205,
          resourceType: "fetch",
        },
      },
    ],
  };

  const archive = unzipSync(await createSessionArchive(session, "# Report"));
  const exportedSession = JSON.parse(
    Buffer.from(archive["session.json"]).toString("utf8"),
  );
  const transactions = JSON.parse(
    Buffer.from(archive["transactions.json"]).toString("utf8"),
  );
  const timeline = JSON.parse(
    Buffer.from(archive["timeline.json"]).toString("utf8"),
  );

  assert.equal(exportedSession.name, session.name);
  assert.equal(transactions.length, 2);
  assert.equal(transactions[0].id, "api-event");
  assert.equal(transactions[0].status, 200);
  assert.equal(transactions[1].id, "playwright-fetch-event");
  assert.equal(transactions[1].status, 201);
  assert.deepEqual(
    timeline.map((event) => event.id),
    ["image-event", "api-event", "playwright-fetch-event"],
  );
  assert.ok(archive["notes.docx"]);
  assert.deepEqual(
    Buffer.from(archive["screenshots/capture.png"]),
    onePixelPng,
  );
  assert.equal(
    Buffer.from(archive["session_report.md"]).toString(),
    "# Report",
  );
  assert.equal(archive["bug-report.md"], undefined);
});
