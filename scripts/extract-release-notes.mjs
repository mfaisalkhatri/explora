import { readFile, writeFile } from "node:fs/promises";

const [version, outputPath] = process.argv.slice(2);
if (!version || !outputPath) {
  throw new Error(
    "Usage: node scripts/extract-release-notes.mjs <version> <output-file>",
  );
}

const changelog = await readFile(
  new URL("../CHANGELOG.md", import.meta.url),
  "utf8",
);
const lines = changelog.split(/\r?\n/);
let sectionStart = -1;
let sectionEnd = lines.length;

for (let index = 0; index < lines.length; index += 1) {
  const heading = /^## \[([^\]]+)\](?:\s|$)/.exec(lines[index]);
  if (!heading) {
    continue;
  }
  if (sectionStart >= 0) {
    sectionEnd = index;
    break;
  }
  if (heading[1] === version) {
    sectionStart = index + 1;
  }
}

if (sectionStart < 0) {
  throw new Error(`CHANGELOG.md has no section for version ${version}.`);
}

const notes = lines.slice(sectionStart, sectionEnd).join("\n").trim();
if (!notes) {
  throw new Error(`CHANGELOG.md section for ${version} is empty.`);
}

await writeFile(outputPath, `${notes}\n`, "utf8");
