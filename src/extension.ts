import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { randomBytes } from "node:crypto";
import * as vscode from "vscode";
import {
  ChromeBrowser,
  findInstalledChrome,
  installChrome,
  installFfmpeg,
  type BrowserRecording,
} from "./chromeBrowser";
import { createNotesDocx } from "./notesDocx";
import { createSessionArchive } from "./sessionArchive";
import { SessionStore } from "./sessionStore";
import { renderWorkspace, type WorkspaceState } from "./webview";
import type { CapturedBrowserEvent, SessionData, TimelineEvent } from "./types";

let store: SessionStore;
let chromeBrowser: ChromeBrowser;
let workspacePanel: vscode.WebviewPanel | undefined;
let extensionContext: vscode.ExtensionContext;
let outputChannel: vscode.OutputChannel;
let extensionLogs: ExtensionLogEntry[] = [];
let workspaceReady = false;
let pendingSessionSetup = false;
let resumeChromeCaptureOnResume = false;

interface ExtensionLogEntry {
  timestamp: string;
  level: "info" | "warning" | "error";
  message: string;
}

function log(level: ExtensionLogEntry["level"], message: string): void {
  const entry: ExtensionLogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  extensionLogs = [...extensionLogs, entry].slice(-300);
  outputChannel?.appendLine(
    `[${entry.timestamp}] ${level.toUpperCase()}: ${message}`,
  );
  void extensionContext.globalState
    .update("explora.logs", extensionLogs)
    .then(undefined, (error: unknown) => {
      outputChannel?.appendLine(
        `ERROR: Could not persist extension logs: ${errorMessage(error)}`,
      );
    });
  void postState();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  store = new SessionStore(context);
  extensionContext = context;
  chromeBrowser = new ChromeBrowser();
  outputChannel = vscode.window.createOutputChannel("Explora");
  extensionLogs = context.globalState.get<ExtensionLogEntry[]>(
    "explora.logs",
    [],
  );
  context.subscriptions.push(outputChannel);
  await store.initialize();

  const launcherView = vscode.window.createTreeView("explora.launcher", {
    treeDataProvider: {
      getTreeItem: (item: vscode.TreeItem) => item,
      getChildren: () => {
        const item = new vscode.TreeItem("Open Testing Workspace");
        item.command = {
          command: "explora.openWorkspace",
          title: "Open Testing Workspace",
        };
        item.tooltip = "Opens the exploratory testing workspace in the editor.";
        return [item];
      },
    },
  });
  context.subscriptions.push(
    launcherView,
    launcherView.onDidChangeVisibility(({ visible }) => {
      if (visible) {
        void openWorkspace(context).catch((error: unknown) => showError(error));
      }
    }),
    vscode.commands.registerCommand("explora.openWorkspace", () =>
      openWorkspace(context),
    ),
    vscode.commands.registerCommand("explora.startSession", () =>
      showSessionSetup(context),
    ),
    vscode.commands.registerCommand("explora.pauseSession", () =>
      pauseSession(),
    ),
    vscode.commands.registerCommand("explora.resumeSession", () =>
      resumeSession(),
    ),
    vscode.commands.registerCommand("explora.finishSession", () =>
      finishSession(),
    ),
    vscode.commands.registerCommand("explora.captureScreenshot", () =>
      requestScreenshot(),
    ),
    vscode.commands.registerCommand("explora.launchChrome", () =>
      launchChrome(),
    ),
    vscode.commands.registerCommand("explora.exportSession", () =>
      exportSession(),
    ),
  );
  await updateSessionContext();
}

export async function deactivate(): Promise<void> {
  if (chromeBrowser) {
    const recording = await chromeBrowser.close();
    await saveBrowserRecording(recording);
  }
}

async function openWorkspace(
  context: vscode.ExtensionContext,
): Promise<vscode.WebviewPanel> {
  if (workspacePanel) {
    workspacePanel.reveal(vscode.ViewColumn.One);
    return workspacePanel;
  }

  const panel = vscode.window.createWebviewPanel(
    "explora.workspace",
    "Explora - Exploratory Testing Assistant",
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      localResourceRoots: webviewResourceRoots(),
      retainContextWhenHidden: true,
    },
  );
  workspacePanel = panel;
  workspaceReady = false;
  panel.webview.html = renderWorkspace(
    panel.webview,
    randomBytes(16).toString("hex"),
  );
  const messageSubscription = panel.webview.onDidReceiveMessage(
    async (message: unknown) => {
      try {
        await handleWorkspaceMessage(message);
      } catch (error) {
        await showError(error);
      }
    },
  );
  const disposeSubscription = panel.onDidDispose(() => {
    if (workspacePanel === panel) {
      workspacePanel = undefined;
      workspaceReady = false;
    }
    messageSubscription.dispose();
    disposeSubscription.dispose();
  });
  context.subscriptions.push(panel, messageSubscription, disposeSubscription);
  return panel;
}

async function handleWorkspaceMessage(message: unknown): Promise<void> {
  if (!isRecord(message) || typeof message.type !== "string") {
    return;
  }

  switch (message.type) {
    case "ready":
      workspaceReady = true;
      await postState();
      await dispatchPendingMessages();
      return;
    case "createSession":
      if (typeof message.name === "string" && typeof message.url === "string") {
        await createSession(message.name, message.url);
      }
      return;
    case "pause":
      await pauseSession();
      return;
    case "resume":
      await resumeSession();
      return;
    case "finish":
      await finishSession();
      return;
    case "chooseFolder":
      await chooseCaptureFolder();
      return;
    case "addNote":
      if (
        typeof message.text === "string" &&
        isNoteType(message.noteType) &&
        (message.screenshotId === undefined ||
          typeof message.screenshotId === "string")
      ) {
        await store.addNote(
          message.text,
          message.noteType,
          message.screenshotId,
        );
        await postState();
      } else {
        throw new Error("The note type or attached screenshot is invalid.");
      }
      return;
    case "saveScreenshot":
      if (
        typeof message.screenshotId === "string" &&
        typeof message.dataUrl === "string"
      ) {
        await store.updateScreenshot(message.screenshotId, message.dataUrl);
        await postState();
      } else {
        throw new Error("The screenshot update is invalid.");
      }
      return;
    case "toggleNetworkCapture":
      if (typeof message.enabled === "boolean") {
        await toggleNetworkCapture(message.enabled);
      }
      return;
    case "captureScreenshot":
      await requestScreenshot();
      return;
    case "launchChrome":
      await launchChrome();
      return;
    case "closeChrome":
      await closeChrome();
      return;
    case "toggleRecording":
      if (typeof message.enabled === "boolean") {
        await setRecordingEnabled(message.enabled);
      }
      return;
    case "clearLogs":
      extensionLogs = [];
      await extensionContext.globalState.update("explora.logs", extensionLogs);
      await postState();
      return;
    case "exportSession":
      await exportSession();
      return;
    case "exportReport":
      await exportReport();
      return;
    case "exportNotesDocx":
      await exportNotesDocx();
      return;
    case "captureError":
      void vscode.window.showWarningMessage(
        `Capture failed: ${String(message.message ?? "Unknown error")}`,
      );
      return;
    default:
      return;
  }
}

async function createSession(name: string, initialUrl: string): Promise<void> {
  const sessionName = name.trim();
  if (!sessionName) {
    throw new Error("Enter a session name.");
  }
  const url = normalizeBrowserUrl(initialUrl);
  if (!store.getCaptureFolder()) {
    throw new Error("Choose a storage folder before starting the session.");
  }

  const chromePath = await ensureChromeInstalled(store.isRecordingEnabled());
  await store.startSession(sessionName, url);
  log("info", `Session "${sessionName}" started.`);
  refreshWebviewResourceRoots();
  try {
    await launchChromeForSession(url, chromePath);
  } catch (error) {
    await store.setStatus("finished");
    await updateSessionContext();
    await postState();
    throw error;
  }
  await updateSessionContext();
  await postState();
}

async function showSessionSetup(
  context: vscode.ExtensionContext,
): Promise<void> {
  const panel = workspacePanel ?? (await openWorkspace(context));
  panel.reveal(vscode.ViewColumn.One);
  pendingSessionSetup = true;
  if (workspaceReady) {
    await dispatchPendingMessages();
  }
}

async function pauseSession(): Promise<void> {
  resumeChromeCaptureOnResume = chromeBrowser.isCapturing();
  if (resumeChromeCaptureOnResume) {
    await chromeBrowser.disableCapture();
  }
  const session = store.getSession();
  if (session?.networkCaptureEnabled) {
    await store.setNetworkCaptureEnabled(false);
  }
  await store.setStatus("paused");
  log("info", "Session paused.");
  await updateSessionContext();
  await postState();
}

async function resumeSession(): Promise<void> {
  await store.setStatus("running");
  log("info", "Session resumed.");
  await updateSessionContext();
  if (resumeChromeCaptureOnResume && chromeBrowser.isRunning()) {
    await chromeBrowser.enableCapture();
    await store.setNetworkCaptureEnabled(true);
  }
  resumeChromeCaptureOnResume = false;
  await postState();
}

async function finishSession(): Promise<void> {
  try {
    await saveBrowserRecording(await chromeBrowser.close());
  } finally {
    await store.setStatus("finished");
    log("info", "Session finished.");
    await updateSessionContext();
    await postState();
  }
}

async function chooseCaptureFolder(): Promise<void> {
  const session = store.getSession();
  if (session && session.status !== "finished") {
    throw new Error(
      "Finish the current session before changing the storage folder.",
    );
  }
  const selected = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: "Use as Explora storage folder",
    title: "Choose where Explora stores testing sessions",
    defaultUri: store.getCaptureFolder()
      ? vscode.Uri.file(store.getCaptureFolder()!)
      : undefined,
  });
  if (!selected?.[0]) {
    return;
  }
  await store.setCaptureFolder(selected[0].fsPath);
  refreshWebviewResourceRoots();
  await postState();
}

async function toggleNetworkCapture(enabled: boolean): Promise<void> {
  const session = store.getSession();
  if (!session || session.status !== "running") {
    throw new Error(
      "Browser capture can only be toggled while a session is running.",
    );
  }
  if (!chromeBrowser.isRunning()) {
    throw new Error(
      "Launch Chrome from this session before enabling browser monitoring.",
    );
  }

  if (enabled) {
    await chromeBrowser.enableCapture();
    await store.setNetworkCaptureEnabled(true);
  } else {
    await chromeBrowser.disableCapture();
    await store.setNetworkCaptureEnabled(false);
  }
  await postState();
}

async function launchChrome(): Promise<void> {
  const session = store.getSession();
  if (!session || session.status !== "running") {
    throw new Error("Start or resume a session before launching Chrome.");
  }
  if (chromeBrowser.isRunning()) {
    throw new Error("Chrome is already running for this session.");
  }

  const input = await vscode.window.showInputBox({
    prompt: "Enter the URL to open in the session Chrome browser.",
    placeHolder: "https://example.com",
    value: session.initialUrl,
    validateInput: validateBrowserUrl,
  });
  if (!input) {
    return;
  }

  const url = normalizeBrowserUrl(input);
  const chromePath = await ensureChromeInstalled(session.recordingEnabled);
  await launchChromeForSession(url, chromePath);
  await postState();
}

async function launchChromeForSession(
  url: string,
  chromePath?: string | null,
): Promise<void> {
  const session = store.getSession();
  if (!session) {
    throw new Error("Start a session before launching Chrome.");
  }
  const resolvedChromePath =
    chromePath === undefined
      ? await ensureChromeInstalled(session.recordingEnabled)
      : chromePath;
  await store.setNetworkCaptureEnabled(true);
  try {
    await chromeBrowser.launch(
      url,
      resolvedChromePath ?? undefined,
      session.recordingEnabled
        ? path.join(session.folderPath, "recordings")
        : undefined,
      (event) => {
        void recordBrowserEvent(event);
      },
      () => {
        void handleChromeClosed();
      },
    );
    await store.addEvent("session", "Chrome browser launched", url);
    log("info", `Chrome launched for session "${session.name}" at ${url}.`);
  } catch (error) {
    await store.setNetworkCaptureEnabled(false);
    log("error", `Chrome launch failed: ${errorMessage(error)}`);
    throw error;
  }
}

async function ensureChromeInstalled(
  recordingEnabled = false,
): Promise<string | null> {
  const installedPath = findInstalledChrome();
  const shouldInstallChrome =
    !installedPath &&
    extensionContext.globalState.get("explora.managedChromeInstalled") !== true;
  if (!shouldInstallChrome && !recordingEnabled) {
    return installedPath ?? null;
  }

  log(
    "info",
    shouldInstallChrome
      ? "Chrome was not found. Starting automatic Chrome installation."
      : "Preparing Playwright video recording support.",
  );
  try {
    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: shouldInstallChrome
          ? "Installing Chrome for Explora"
          : "Preparing video recording for Explora",
        cancellable: false,
      },
      async (progress) => {
        progress.report({
          message: shouldInstallChrome
            ? "Chrome is getting installed. This may take a few minutes."
            : "Preparing Playwright video support. This may take a few minutes.",
        });
        if (shouldInstallChrome) {
          await installChrome(extensionContext.extensionPath);
        }
        if (recordingEnabled) {
          await installFfmpeg(extensionContext.extensionPath);
        }
      },
    );
    if (shouldInstallChrome) {
      await extensionContext.globalState.update(
        "explora.managedChromeInstalled",
        true,
      );
      log("info", "Chrome installation completed.");
    }
    if (recordingEnabled) {
      log("info", "Playwright video support is ready.");
    }
    return installedPath ?? null;
  } catch (error) {
    log("error", `Chrome installation failed: ${errorMessage(error)}`);
    throw new Error(
      `Chrome is not installed and automatic installation failed: ${errorMessage(error)}`,
      { cause: error },
    );
  }
}

async function saveBrowserRecording(
  recording: BrowserRecording | undefined,
): Promise<void> {
  if (!recording) {
    return;
  }
  await store.saveRecordingFile(recording.path, recording.durationMs);
  log(
    "info",
    `Playwright recording saved (${Math.round(recording.durationMs)} ms).`,
  );
  await postState();
}

async function closeChrome(): Promise<void> {
  try {
    await saveBrowserRecording(await chromeBrowser.close());
  } finally {
    const session = store.getSession();
    if (session?.networkCaptureEnabled) {
      await store.setNetworkCaptureEnabled(false);
    }
    if (session && session.status !== "finished") {
      await store.addEvent("session", "Chrome browser closed");
      log(
        "warning",
        "The session Chrome browser closed before the session finished.",
      );
    }
    await postState();
  }
}

async function handleChromeClosed(): Promise<void> {
  try {
    const session = store.getSession();
    if (session && session.status !== "finished") {
      if (session.networkCaptureEnabled) {
        await store.setNetworkCaptureEnabled(false);
      }
      await store.addEvent("session", "Chrome browser closed");
      log(
        "warning",
        "The session Chrome browser closed before the session finished.",
      );
    }
    await postState();
  } catch (error) {
    await showError(error);
  }
}

async function setRecordingEnabled(enabled: boolean): Promise<void> {
  const session = store.getSession();
  if (session && session.status !== "finished") {
    throw new Error(
      "Finish the current session before changing its recording preference.",
    );
  }
  await store.setRecordingEnabled(enabled);
  log(
    "info",
    `Playwright session recording ${enabled ? "enabled" : "disabled"} for future sessions.`,
  );
  await postState();
}

function validateBrowserUrl(value: string): string | undefined {
  try {
    normalizeBrowserUrl(value);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function normalizeBrowserUrl(value: string): string {
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  const url = new URL(candidate);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Use an HTTP or HTTPS URL.");
  }
  return url.toString();
}

async function recordBrowserEvent(event: CapturedBrowserEvent): Promise<void> {
  try {
    await store.recordBrowserEvent(event);
    await postState();
  } catch (error) {
    await showError(error);
  }
}

async function requestScreenshot(): Promise<void> {
  if (!chromeBrowser.isRunning()) {
    throw new Error(
      "Launch Chrome from the current session before capturing a screenshot.",
    );
  }
  const panel = workspacePanel ?? (await openWorkspace(extensionContext));
  panel.reveal(vscode.ViewColumn.One);
  const screenshotData = `data:image/png;base64,${await chromeBrowser.captureScreenshot()}`;
  await store.saveScreenshot(screenshotData);
  await postState();
}

async function dispatchPendingMessages(): Promise<void> {
  if (!workspacePanel || !workspaceReady) {
    return;
  }
  if (pendingSessionSetup) {
    pendingSessionSetup = false;
    await workspacePanel.webview.postMessage({ type: "showSessionSetup" });
  }
}

async function exportSession(): Promise<void> {
  const session = store.getSession();
  if (!session) {
    throw new Error("There is no session to export.");
  }
  if (session.status !== "finished") {
    throw new Error("Finish the session before exporting its ZIP.");
  }

  const defaultName = `${safeFilename(session.name)}.zip`;
  const destination = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(path.join(os.homedir(), defaultName)),
    filters: { "ZIP archive": ["zip"] },
    saveLabel: "Export session",
    title: "Export Explora session",
  });
  if (!destination) {
    return;
  }

  const archive = await createSessionArchive(session, createReport(session));
  await fs.writeFile(destination.fsPath, archive);
  void vscode.window.showInformationMessage(
    `Explora session exported to ${destination.fsPath}`,
  );
}

async function exportNotesDocx(): Promise<void> {
  const session = store.getSession();
  if (!session) {
    throw new Error("There is no session to export notes from.");
  }
  const destination = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(
      path.join(os.homedir(), `${safeFilename(session.name)}-notes.docx`),
    ),
    filters: { "Word document": ["docx"] },
    saveLabel: "Export notes",
    title: "Export Explora notes",
  });
  if (!destination) {
    return;
  }
  await fs.writeFile(destination.fsPath, await createNotesDocx(session));
  void vscode.window.showInformationMessage(
    `Explora notes exported to ${destination.fsPath}`,
  );
}

async function exportReport(): Promise<void> {
  const session = store.getSession();
  if (!session) {
    throw new Error("There is no session to report.");
  }
  const destination = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(
      path.join(os.homedir(), `${safeFilename(session.name)}-report.md`),
    ),
    filters: { "Markdown report": ["md"] },
    saveLabel: "Save report",
    title: "Save Explora bug report",
  });
  if (!destination) {
    return;
  }
  await fs.writeFile(destination.fsPath, createReport(session), "utf8");
  void vscode.window.showInformationMessage(
    `Explora report saved to ${destination.fsPath}`,
  );
}

function createReport(session: SessionData): string {
  const events = [...session.events].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
  const slowEvents = events.filter((event) => {
    const duration = event.data?.durationMs;
    return (
      typeof duration === "number" &&
      duration >= (event.type === "performance" ? 2500 : 1000)
    );
  });
  const lines = [
    `# Exploratory testing report: ${session.name}`,
    "",
    `- **Session ID:** ${session.id}`,
    `- **Started:** ${session.createdAt}`,
    `- **Updated:** ${session.updatedAt}`,
    `- **Status:** ${session.status}`,
    `- **Screenshots:** ${session.screenshots.length}`,
    `- **Screen recordings:** ${session.recordings.length}`,
    `- **Notes:** ${session.notes.length}`,
    "",
    "## Notes",
    "",
    ...(session.notes.length
      ? session.notes.map(
          (note) =>
            `- **${note.timestamp} · ${(note.type || "observation").toUpperCase()}**${note.screenshotId ? ` _(screenshot: ${session.screenshots.find((screenshot) => screenshot.id === note.screenshotId)?.filename ?? "attached"})_` : ""}: ${note.text.replace(/\n/g, "\n  ")}`,
        )
      : ["_No notes recorded._"]),
    "",
    "## Slow pages and data operations",
    "",
    ...(slowEvents.length
      ? slowEvents.map(
          (event) =>
            `- **${event.timestamp}** ${event.title}${event.detail ? ` — ${event.detail}` : ""}`,
        )
      : ["_No slow operations recorded._"]),
    "",
    "## Timeline",
    "",
    ...(events.length
      ? events.map((event) => timelineMarkdown(event))
      : ["_No events recorded._"]),
    "",
  ];
  return lines.join("\n");
}

function timelineMarkdown(event: TimelineEvent): string {
  return `- **${event.timestamp} · ${event.type} · ${event.title}**${event.detail ? ` — ${event.detail.replace(/\n/g, " ")}` : ""}`;
}

function safeFilename(value: string): string {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "explora-session"
  );
}

async function updateSessionContext(): Promise<void> {
  const status = store.getSession()?.status;
  await vscode.commands.executeCommand(
    "setContext",
    "explora.sessionActive",
    status === "running",
  );
  await vscode.commands.executeCommand(
    "setContext",
    "explora.sessionPaused",
    status === "paused",
  );
}

async function postState(): Promise<void> {
  if (!workspacePanel || !workspaceReady) {
    return;
  }
  const session = store.getSession();
  const state: WorkspaceState = {
    session,
    captureFolder: store.getCaptureFolder(),
    recordingEnabled: store.isRecordingEnabled(),
    chromeRunning: chromeBrowser.isRunning(),
    chromeCaptureRunning: chromeBrowser.isCapturing(),
    logs: [...extensionLogs],
    screenshotUris: session
      ? Object.fromEntries(
          session.screenshots.map((screenshot) => [
            screenshot.id,
            workspacePanel!.webview
              .asWebviewUri(
                vscode.Uri.file(
                  path.join(session.folderPath, screenshot.filename),
                ),
              )
              .toString() + `?v=${encodeURIComponent(session.updatedAt)}`,
          ]),
        )
      : {},
  };
  await workspacePanel.webview.postMessage({ type: "state", state });
}

function webviewResourceRoots(): vscode.Uri[] {
  const paths = [
    store.getCaptureFolder(),
    store.getSession()?.folderPath,
  ].filter((value): value is string => Boolean(value));
  return [...new Set(paths)].map((folder) => vscode.Uri.file(folder));
}

function refreshWebviewResourceRoots(): void {
  if (workspacePanel) {
    workspacePanel.webview.options = {
      ...workspacePanel.webview.options,
      localResourceRoots: webviewResourceRoots(),
    };
  }
}

function isNoteType(
  value: unknown,
): value is "observation" | "bug" | "question" {
  return value === "observation" || value === "bug" || value === "question";
}

async function showError(error: unknown): Promise<void> {
  const message = error instanceof Error ? error.message : String(error);
  log("error", message);
  void vscode.window.showErrorMessage(`Explora: ${message}`);
  if (workspacePanel) {
    await workspacePanel.webview.postMessage({ type: "error", message });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
