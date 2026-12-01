import { mkdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptDirectory, "..");
const manifest = JSON.parse(
  await readFile(path.join(projectDirectory, "package.json"), "utf8"),
);
const outputDirectory = path.join(projectDirectory, "dist");
const packageFile = path.join(
  outputDirectory,
  `${manifest.name}-${manifest.version}.vsix`,
);
const vsceCli = path.join(
  projectDirectory,
  "node_modules",
  "@vscode",
  "vsce",
  "vsce",
);

await mkdir(outputDirectory, { recursive: true });
run(process.execPath, [
  vsceCli,
  "package",
  "--allow-missing-repository",
  "--out",
  packageFile,
]);

if (process.argv.includes("--install")) {
  run("code", ["--install-extension", packageFile, "--force"]);
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectDirectory,
    stdio: "inherit",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} exited with status ${result.status ?? "unknown"}.`,
    );
  }
}
