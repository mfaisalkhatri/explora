const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { unzipSync } = require("fflate");
const { createNotesDocx } = require("../dist/notesDocx.js");

const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/Yl8AAAAASUVORK5CYII=",
  "base64",
);

test("notes DOCX contains all notes and embeds their attached screenshots", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "explora-docx-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "screenshots"));
  await fs.writeFile(
    path.join(root, "screenshots", "capture.png"),
    onePixelPng,
  );

  const document = await createNotesDocx({
    id: "session-id",
    name: "Checkout <exploration>",
    createdAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:00:00.000Z",
    status: "finished",
    folderPath: root,
    networkCaptureEnabled: false,
    notes: [
      {
        id: "note-1",
        timestamp: "2026-01-01T10:01:00.000Z",
        type: "bug",
        text: "Checkout <button> failed",
        screenshotId: "screenshot-1",
      },
      {
        id: "note-2",
        timestamp: "2026-01-01T10:02:00.000Z",
        type: "question",
        text: "Should this field be optional?",
      },
    ],
    screenshots: [
      {
        id: "screenshot-1",
        timestamp: "2026-01-01T10:00:30.000Z",
        filename: "screenshots/capture.png",
      },
    ],
    recordings: [],
    events: [],
  });
  const files = unzipSync(document);
  const xml = Buffer.from(files["word/document.xml"]).toString("utf8");

  assert.match(xml, /Checkout &lt;exploration&gt;/);
  assert.match(xml, /BUG/);
  assert.match(xml, /Checkout &lt;button&gt; failed/);
  assert.match(xml, /QUESTION/);
  assert.match(xml, /Should this field be optional\?/);
  assert.match(xml, /r:embed="rIdImage1"/);
  assert.deepEqual(Buffer.from(files["word/media/image1.png"]), onePixelPng);
  assert.match(
    Buffer.from(files["word/_rels/document.xml.rels"]).toString("utf8"),
    /Target="media\/image1\.png"/,
  );
});
