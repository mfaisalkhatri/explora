const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const scriptPath = path.join(__dirname, "../scripts/extract-release-notes.mjs");

test("release notes extraction selects only the requested changelog version", async (t) => {
  const directory = await fs.mkdtemp(
    path.join(os.tmpdir(), "explora-release-"),
  );
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const outputPath = path.join(directory, "notes.md");

  const result = spawnSync(
    process.execPath,
    [scriptPath, "0.1.0", outputPath],
    {
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr);

  const notes = await fs.readFile(outputPath, "utf8");
  assert.match(notes, /Session-based exploratory testing/);
  assert.doesNotMatch(notes, /^## \[0\.1\.0\]/m);
});

test("release notes extraction fails when the version has no changelog section", () => {
  const result = spawnSync(
    process.execPath,
    [scriptPath, "9.9.9", "unused.md"],
    { encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /CHANGELOG\.md has no section for version 9\.9\.9/,
  );
});
