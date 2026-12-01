const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const manifest = require("../package.json");
const publishWorkflow = fs.readFileSync(
  path.join(__dirname, "../.github/workflows/publish.yml"),
  "utf8",
);
const releaseWorkflow = fs.readFileSync(
  path.join(__dirname, "../.github/workflows/release.yml"),
  "utf8",
);
const packageScript = fs.readFileSync(
  path.join(__dirname, "../scripts/package-extension.mjs"),
  "utf8",
);
const extensionSource = fs.readFileSync(
  path.join(__dirname, "../src/extension.ts"),
  "utf8",
);

test("Explora is in the Activity Bar and opens the editor workspace", () => {
  const command = manifest.contributes.commands.find(
    (entry) => entry.command === "explora.openWorkspace",
  );
  const container = manifest.contributes.viewsContainers.activitybar.find(
    (entry) => entry.id === "explora",
  );
  const launcher = manifest.contributes.views.explora.find(
    (entry) => entry.id === "explora.launcher",
  );

  assert.ok(command);
  assert.ok(container);
  assert.ok(launcher);
  assert.equal(container.icon, "resources/explora-icon.svg");
  assert.match(extensionSource, /createTreeView\("explora\.launcher"/);
  assert.match(extensionSource, /onDidChangeVisibility\(\(\{ visible \}\)/);
  assert.doesNotMatch(extensionSource, /createStatusBarItem\(/);
  assert.ok(
    manifest.activationEvents.includes("onCommand:explora.openWorkspace"),
  );
  assert.ok(manifest.activationEvents.includes("onView:explora.launcher"));
  assert.equal(manifest.displayName, "Explora - Exploratory Testing Assistant");
  assert.equal(
    manifest.description,
    "A session-centric tool that assists in manual exploratory testing",
  );
});

test("Playwright is bundled and Chrome installation no longer uses settings overrides", () => {
  assert.ok(manifest.dependencies.playwright);
  assert.equal(manifest.contributes.configuration, undefined);
  assert.match(extensionSource, /Installing Chrome for Explora/);
  assert.match(
    extensionSource,
    /Chrome is getting installed\. This may take a few minutes\./,
  );
  assert.match(
    extensionSource,
    /installChrome\(extensionContext\.extensionPath\)/,
  );
});

test("Marketplace package declares the source repository", () => {
  assert.equal(manifest.publisher, "mfaisalkhatri");
  assert.deepEqual(manifest.repository, {
    type: "git",
    url: "https://github.com/mfaisalkhatri/explora.git",
  });
});

test("Marketplace publishing workflow uses VSCE OIDC with the supported CLI version", () => {
  assert.match(manifest.devDependencies["@vscode/vsce"], /^\^4\./);
  assert.match(publishWorkflow, /id-token:\s*write/);
  assert.match(publishWorkflow, /npx @vscode\/vsce publish --oidc/);
});

test("Publishing workflow creates a versioned VSIX GitHub release with changelog notes", () => {
  assert.match(
    packageScript,
    /explora-manual-exploratory-testing-\$\{manifest\.version\}\.vsix/,
  );
  assert.match(publishWorkflow, /npx @vscode\/vsce publish --oidc/);
  assert.doesNotMatch(publishWorkflow, /action-gh-release/);
  assert.match(releaseWorkflow, /workflow_dispatch:/);
  assert.match(releaseWorkflow, /workflow_run:/);
  assert.match(releaseWorkflow, /github\.event_name == 'workflow_dispatch'/);
  assert.match(
    releaseWorkflow,
    /github\.event\.workflow_run\.conclusion == 'success'/,
  );
  assert.match(releaseWorkflow, /contents:\s*write/);
  assert.match(releaseWorkflow, /uses: softprops\/action-gh-release@v2/);
  assert.match(releaseWorkflow, /body_path: dist\/release-notes\.md/);
  assert.match(
    releaseWorkflow,
    /files: dist\/explora-manual-exploratory-testing-\$\{\{ steps\.metadata\.outputs\.version \}\}\.vsix/,
  );
});
