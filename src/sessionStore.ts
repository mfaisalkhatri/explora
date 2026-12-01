import * as fs from "node:fs/promises";
import * as path from "node:path";
import { randomUUID } from "node:crypto";
import type { ExtensionContext } from "vscode";
import type {
  EventType,
  NoteType,
  SessionData,
  SessionNote,
  SessionScreenshot,
  TimelineEvent,
} from "./types";

const MAX_SCREENSHOT_BYTES = 20 * 1024 * 1024;
const MAX_RECORDING_BYTES = 80 * 1024 * 1024;
const PNG_DATA_URL = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/;
const WEBM_DATA_URL = /^data:video\/webm;base64,([A-Za-z0-9+/=]+)$/;

export class SessionStore {
  private readonly statePath: string;
  private readonly settingsPath: string;
  private session: SessionData | undefined;
  private captureFolder: string | undefined;
  private recordingEnabled = false;
  private persistenceQueue: Promise<void> = Promise.resolve();

  constructor(private readonly context: ExtensionContext) {
    this.statePath = path.join(
      context.globalStorageUri.fsPath,
      "current-session.json",
    );
    this.settingsPath = path.join(
      context.globalStorageUri.fsPath,
      "settings.json",
    );
  }

  async initialize(): Promise<void> {
    await fs.mkdir(this.context.globalStorageUri.fsPath, { recursive: true });

    try {
      const settings = JSON.parse(
        await fs.readFile(this.settingsPath, "utf8"),
      ) as {
        captureFolder?: string;
        recordingEnabled?: boolean;
      };
      this.captureFolder = settings.captureFolder;
      this.recordingEnabled = settings.recordingEnabled === true;
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
    }

    try {
      this.session = JSON.parse(
        await fs.readFile(this.statePath, "utf8"),
      ) as SessionData;
      this.session.recordings ??= [];
      this.session.recordingEnabled ??= false;
      for (const note of this.session.notes) {
        note.type ??= "observation";
      }
      if (this.session.status === "running") {
        this.session.status = "paused";
        this.session.networkCaptureEnabled = false;
        this.record(
          "session",
          "Session restored",
          "Session paused when VS Code closed.",
        );
        await this.persist();
      }
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
    }
  }

  getSession(): SessionData | undefined {
    return this.session;
  }

  getCaptureFolder(): string | undefined {
    return this.captureFolder;
  }

  isRecordingEnabled(): boolean {
    return this.recordingEnabled;
  }

  async setCaptureFolder(folder: string): Promise<void> {
    this.captureFolder = folder;
    await fs.mkdir(folder, { recursive: true });
    await this.persistSettings();
  }

  async setRecordingEnabled(enabled: boolean): Promise<void> {
    this.recordingEnabled = enabled;
    await this.persistSettings();
  }

  async startSession(name: string, initialUrl = ""): Promise<SessionData> {
    if (!this.captureFolder) {
      throw new Error("Choose a storage folder before starting a session.");
    }
    if (this.session && this.session.status !== "finished") {
      throw new Error(
        "Finish the current session before starting another one.",
      );
    }

    const sessionName = name.trim();
    if (!sessionName || !isValidSessionFolderName(sessionName)) {
      throw new Error(
        "Use a session name without path separators or characters that are invalid in folder names.",
      );
    }

    const id = randomUUID();
    const createdAt = new Date().toISOString();
    const folderPath = path.join(this.captureFolder, sessionName);
    try {
      await fs.mkdir(folderPath);
    } catch (error) {
      if (isAlreadyExists(error)) {
        throw new Error(
          `A session folder named "${sessionName}" already exists. Choose a different session name or move the existing folder.`,
          { cause: error },
        );
      }
      throw error;
    }
    await fs.mkdir(path.join(folderPath, "screenshots"));

    this.session = {
      id,
      name: sessionName,
      createdAt,
      updatedAt: createdAt,
      status: "running",
      folderPath,
      initialUrl,
      recordingEnabled: this.recordingEnabled,
      networkCaptureEnabled: false,
      notes: [],
      screenshots: [],
      recordings: [],
      events: [],
    };
    this.record("session", "Session started");
    await this.persist();
    return this.session;
  }

  async setStatus(status: "running" | "paused" | "finished"): Promise<void> {
    const session = this.requireSession();
    if (session.status === "finished") {
      throw new Error("This session has already been finished.");
    }
    if (session.status === status) {
      return;
    }

    session.status = status;
    if (status === "finished") {
      session.networkCaptureEnabled = false;
      session.finishedAt = new Date().toISOString();
    }
    this.record(
      "session",
      status === "running"
        ? "Session resumed"
        : status === "paused"
          ? "Session paused"
          : "Session finished",
    );
    await this.persist();
  }

  async setNetworkCaptureEnabled(enabled: boolean): Promise<void> {
    const session = this.requireSession();
    session.networkCaptureEnabled = enabled;
    this.record(
      "session",
      enabled ? "Browser capture enabled" : "Browser capture disabled",
      enabled
        ? "Network, console, and page timing capture is active."
        : undefined,
    );
    await this.persist();
  }

  async addNote(
    text: string,
    type: NoteType = "observation",
    screenshotId?: string,
  ): Promise<SessionNote> {
    const session = this.requireWritableSession();
    const note: SessionNote = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      type,
      text: text.trim(),
      screenshotId,
    };
    if (!note.text) {
      throw new Error("A note cannot be empty.");
    }
    if (
      screenshotId &&
      !session.screenshots.some((screenshot) => screenshot.id === screenshotId)
    ) {
      throw new Error(
        "The selected screenshot does not belong to this session.",
      );
    }

    session.notes.push(note);
    this.record(
      "note",
      `${type[0].toUpperCase()}${type.slice(1)} added`,
      note.text,
      {
        noteId: note.id,
        noteType: type,
        screenshotId,
      },
    );
    await this.persist();
    return note;
  }

  async saveScreenshot(dataUrl: string): Promise<SessionScreenshot> {
    const session = this.requireWritableSession();
    const image = decodePng(dataUrl);
    const capturedAt = new Date();
    const screenshotId = randomUUID();
    const timestamp = formatScreenshotTimestamp(capturedAt);
    let filename = `${timestamp}.png`;
    for (let suffix = 1; ; suffix += 1) {
      const screenshotPath = path.join(
        session.folderPath,
        "screenshots",
        filename,
      );
      try {
        await fs.writeFile(screenshotPath, image, { flag: "wx" });
        break;
      } catch (error) {
        if (!isAlreadyExists(error)) {
          throw error;
        }
        filename = `${timestamp}_${String(suffix).padStart(2, "0")}.png`;
      }
    }
    const screenshot: SessionScreenshot = {
      id: screenshotId,
      timestamp: capturedAt.toISOString(),
      filename: path.posix.join("screenshots", filename),
    };
    session.screenshots.push(screenshot);
    this.record("screenshot", `Screenshot captured: ${filename}`, undefined, {
      screenshotId,
      filename: screenshot.filename,
    });
    await this.persist();
    return screenshot;
  }

  async updateScreenshot(id: string, dataUrl: string): Promise<void> {
    const session = this.requireWritableSession();
    const screenshot = session.screenshots.find((item) => item.id === id);
    if (!screenshot) {
      throw new Error(
        "The selected screenshot does not belong to this session.",
      );
    }

    const image = decodePng(dataUrl);
    const screenshotPath = path.join(session.folderPath, screenshot.filename);
    const temporaryPath = `${screenshotPath}.${randomUUID()}.tmp`;
    await fs.writeFile(temporaryPath, image, { flag: "wx" });
    await fs.rename(temporaryPath, screenshotPath);
    this.record(
      "screenshot",
      `Screenshot annotated: ${path.basename(screenshot.filename)}`,
      undefined,
      {
        screenshotId: screenshot.id,
        filename: screenshot.filename,
      },
    );
    await this.persist();
  }

  async saveRecording(dataUrl: string, durationMs: number): Promise<void> {
    const match = WEBM_DATA_URL.exec(dataUrl);
    if (!match) {
      throw new Error("Recording data was not a valid WebM video.");
    }

    const video = Buffer.from(match[1], "base64");
    await this.persistRecording(video, durationMs);
  }

  async saveRecordingFile(
    sourcePath: string,
    durationMs: number,
  ): Promise<void> {
    if (path.extname(sourcePath).toLowerCase() !== ".webm") {
      throw new Error("Playwright recording was not a WebM video.");
    }
    const { size } = await fs.stat(sourcePath);
    if (size === 0 || size > MAX_RECORDING_BYTES) {
      throw new Error(
        "Screen recording must be non-empty and smaller than 80 MB.",
      );
    }
    const video = await fs.readFile(sourcePath);
    await this.persistRecording(video, durationMs);
    await fs.unlink(sourcePath);
  }

  private async persistRecording(
    video: Buffer,
    durationMs: number,
  ): Promise<void> {
    const session = this.requireSession();
    if (video.length === 0 || video.length > MAX_RECORDING_BYTES) {
      throw new Error(
        "Screen recording must be non-empty and smaller than 80 MB.",
      );
    }
    if (!Number.isFinite(durationMs) || durationMs <= 0) {
      throw new Error("Screen recording duration is invalid.");
    }

    const filename = `recording-${String(session.recordings.length + 1).padStart(3, "0")}.webm`;
    const relativePath = path.posix.join("recordings", filename);
    await fs.mkdir(path.join(session.folderPath, "recordings"), {
      recursive: true,
    });
    await fs.writeFile(path.join(session.folderPath, relativePath), video, {
      flag: "wx",
    });
    const recording = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      filename: relativePath,
      durationMs: Math.round(durationMs),
    };
    session.recordings.push(recording);
    this.record(
      "recording",
      `Screen recording saved: ${filename}`,
      `${recording.durationMs} ms`,
      {
        recordingId: recording.id,
        filename: relativePath,
        durationMs: recording.durationMs,
      },
    );
    await this.persist();
  }

  async recordBrowserEvent(event: {
    type: EventType;
    timestamp: string;
    title: string;
    detail?: string;
    data?: Record<string, unknown>;
  }): Promise<void> {
    const session = this.session;
    if (
      !session ||
      session.status !== "running" ||
      !session.networkCaptureEnabled
    ) {
      return;
    }
    this.record(
      event.type,
      event.title,
      event.detail,
      event.data,
      event.timestamp,
    );
    await this.persist();
  }

  async addEvent(
    type: EventType,
    title: string,
    detail?: string,
    data?: Record<string, unknown>,
  ): Promise<void> {
    this.requireWritableSession();
    this.record(type, title, detail, data);
    await this.persist();
  }

  private record(
    type: EventType,
    title: string,
    detail?: string,
    data?: Record<string, unknown>,
    timestamp = new Date().toISOString(),
  ): void {
    if (!this.session) {
      return;
    }
    const event: TimelineEvent = {
      id: randomUUID(),
      timestamp,
      type,
      title,
      detail,
      data,
    };
    this.session.events.push(event);
    this.session.updatedAt = new Date().toISOString();
  }

  private requireSession(): SessionData {
    if (!this.session) {
      throw new Error("Start a session first.");
    }
    return this.session;
  }

  private requireWritableSession(): SessionData {
    const session = this.requireSession();
    if (session.status === "finished") {
      throw new Error("This session has already been finished.");
    }
    return session;
  }

  private async persist(): Promise<void> {
    const session = this.session;
    if (!session) {
      return;
    }
    session.updatedAt = new Date().toISOString();
    const snapshot = `${JSON.stringify(session, null, 2)}\n`;
    const write = this.persistenceQueue
      .catch(() => undefined)
      .then(async () => {
        await this.writeText(this.statePath, snapshot);
        await this.writeText(
          path.join(session.folderPath, "session.json"),
          snapshot,
        );
      });
    this.persistenceQueue = write;
    await write;
  }

  private async writeJson(filePath: string, value: unknown): Promise<void> {
    await this.writeText(filePath, `${JSON.stringify(value, null, 2)}\n`);
  }

  private async persistSettings(): Promise<void> {
    await this.writeJson(this.settingsPath, {
      captureFolder: this.captureFolder,
      recordingEnabled: this.recordingEnabled,
    });
  }

  private async writeText(filePath: string, value: string): Promise<void> {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
    await fs.writeFile(temporaryPath, value, "utf8");
    await fs.rename(temporaryPath, filePath);
  }
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

function isAlreadyExists(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "EEXIST"
  );
}

function decodePng(dataUrl: string): Buffer {
  const match = PNG_DATA_URL.exec(dataUrl);
  if (!match) {
    throw new Error("Screenshot data was not a valid PNG image.");
  }

  const image = Buffer.from(match[1], "base64");
  if (image.length === 0 || image.length > MAX_SCREENSHOT_BYTES) {
    throw new Error("Screenshot must be smaller than 20 MB.");
  }
  if (
    !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    throw new Error("Screenshot data was not a valid PNG image.");
  }
  return image;
}

function formatScreenshotTimestamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}_${pad(date.getMonth() + 1)}_${date.getFullYear()}_${pad(date.getHours())}_${pad(date.getMinutes())}_${pad(date.getSeconds())}`;
}

function isValidSessionFolderName(value: string): boolean {
  const containsControlCharacter = [...value].some((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint !== undefined && codePoint < 32;
  });
  return (
    value !== "." &&
    value !== ".." &&
    path.basename(value) === value &&
    path.win32.basename(value) === value &&
    !/[<>:"/\\|?*]/.test(value) &&
    !containsControlCharacter &&
    !/[. ]$/.test(value)
  );
}
