import { randomUUID } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";
import { getChromePath } from "chrome-launcher";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
  type Request,
} from "playwright";
import { interactionTrackingSource } from "./interactionTracking";
import type { CapturedBrowserEvent } from "./types";

const execFile = promisify(execFileCallback);
const MAX_CONSOLE_MESSAGE_LENGTH = 2_000;
const MAX_INTERACTION_FIELD_LENGTH = 160;

interface NetworkRequest {
  url: string;
  method: string;
  startedAt: number;
  resourceType: string;
  status?: number;
}

export interface BrowserRecording {
  path: string;
  durationMs: number;
}

export function findInstalledChrome(): string | undefined {
  try {
    return getChromePath();
  } catch {
    return undefined;
  }
}

export async function installChrome(extensionPath: string): Promise<void> {
  await installPlaywrightComponent(extensionPath, "chrome");
}

export async function installFfmpeg(extensionPath: string): Promise<void> {
  await installPlaywrightComponent(extensionPath, "ffmpeg");
}

async function installPlaywrightComponent(
  extensionPath: string,
  component: "chrome" | "ffmpeg",
): Promise<void> {
  const cliPath = path.join(
    extensionPath,
    "node_modules",
    "playwright",
    "cli.js",
  );
  try {
    await execFile(process.execPath, [cliPath, "install", component], {
      maxBuffer: 20 * 1024 * 1024,
      timeout: 10 * 60 * 1_000,
    });
  } catch (error) {
    const stderr =
      typeof error === "object" &&
      error !== null &&
      "stderr" in error &&
      typeof error.stderr === "string"
        ? error.stderr.trim()
        : "";
    throw new Error(
      `Playwright ${component} installation failed: ${errorMessage(error)}${stderr ? `\n${stderr}` : ""}`,
      { cause: error },
    );
  }
}

export class ChromeBrowser {
  private browser: Browser | undefined;
  private context: BrowserContext | undefined;
  private page: Page | undefined;
  private onEvent: ((event: CapturedBrowserEvent) => void) | undefined;
  private onChromeClosed: (() => void) | undefined;
  private readonly requests = new Map<Request, NetworkRequest>();
  private captureEnabled = false;
  private recordingStartedAt = 0;
  private completedRecording: BrowserRecording | undefined;
  private disconnectPromise: Promise<void> | undefined;

  async launch(
    url: string,
    chromePath: string | undefined,
    recordingDirectory: string | undefined,
    onEvent: (event: CapturedBrowserEvent) => void,
    onChromeClosed: () => void,
  ): Promise<void> {
    if (this.browser) {
      throw new Error("The Explora Chrome browser is already running.");
    }

    this.onEvent = onEvent;
    this.onChromeClosed = onChromeClosed;
    try {
      const browser = await chromium.launch({
        headless: false,
        ...(chromePath
          ? { executablePath: chromePath }
          : { channel: "chrome" }),
        args: [
          "--no-first-run",
          "--no-default-browser-check",
          "--start-maximized",
        ],
      });
      this.browser = browser;
      browser.on("disconnected", () => {
        this.disconnectPromise = this.handleUnexpectedDisconnect(browser);
      });

      const contextOptions = recordingDirectory
        ? {
            viewport: null,
            recordVideo: { dir: recordingDirectory },
          }
        : { viewport: null };
      if (recordingDirectory) {
        await fs.mkdir(recordingDirectory, { recursive: true });
      }
      const context = await browser.newContext(contextOptions);
      this.context = context;
      await this.bindInteractionTracking(context);
      const page = await context.newPage();
      this.page = page;
      this.bindPageEvents(page);
      this.captureEnabled = true;
      this.recordingStartedAt = Date.now();
      await page.goto(url, { waitUntil: "commit" });
    } catch (error) {
      await this.close();
      throw new Error(`Could not launch Chrome: ${errorMessage(error)}`, {
        cause: error,
      });
    }
  }

  async enableCapture(): Promise<void> {
    if (!this.page) {
      throw new Error(
        "Launch Chrome from this session before enabling browser monitoring.",
      );
    }
    this.captureEnabled = true;
  }

  async disableCapture(): Promise<void> {
    this.captureEnabled = false;
    this.requests.clear();
  }

  async captureScreenshot(): Promise<string> {
    if (!this.page || this.page.isClosed()) {
      throw new Error(
        "Launch Chrome from this session before capturing a screenshot.",
      );
    }
    return (await this.page.screenshot({ type: "png" })).toString("base64");
  }

  async close(): Promise<BrowserRecording | undefined> {
    const browser = this.browser;
    if (!browser) {
      await this.disconnectPromise;
      const completed = this.completedRecording;
      this.completedRecording = undefined;
      return completed;
    }

    const context = this.context;
    const page = this.page;
    const recording = page?.video();
    const durationMs = Math.max(0, Date.now() - this.recordingStartedAt);
    this.browser = undefined;
    this.context = undefined;
    this.page = undefined;
    this.onEvent = undefined;
    this.onChromeClosed = undefined;
    this.captureEnabled = false;
    this.requests.clear();

    let closeError: unknown;
    try {
      await context?.close();
    } catch (error) {
      closeError = error;
    }
    try {
      await browser?.close();
    } catch (error) {
      closeError ??= error;
    }
    if (closeError) {
      throw new Error(
        `Could not close the session Chrome browser: ${errorMessage(closeError)}`,
        {
          cause: closeError,
        },
      );
    }

    if (recording) {
      const recordingPath = await recording.path();
      this.completedRecording = { path: recordingPath, durationMs };
    }
    const completed = this.completedRecording;
    this.completedRecording = undefined;
    this.disconnectPromise = undefined;
    return completed;
  }

  isRunning(): boolean {
    return this.browser !== undefined;
  }

  isCapturing(): boolean {
    return this.captureEnabled;
  }

  private bindPageEvents(page: Page): void {
    page.on("request", (request) => {
      if (!this.captureEnabled) {
        return;
      }
      this.requests.set(request, {
        url: routeFromUrl(request.url()),
        method: request.method(),
        startedAt: Date.now(),
        resourceType: request.resourceType(),
      });
    });

    page.on("requestfinished", (request) => {
      const captured = this.requests.get(request);
      if (!captured) {
        return;
      }
      this.requests.delete(request);
      this.emitNetworkEvent(captured, Date.now(), captured.status);
    });

    page.on("response", (response) => {
      const request = this.requests.get(response.request());
      if (request) {
        request.status = response.status();
      }
    });

    page.on("requestfailed", (request) => {
      const captured = this.requests.get(request);
      if (!captured) {
        return;
      }
      this.requests.delete(request);
      const durationMs = Math.max(0, Date.now() - captured.startedAt);
      const failure = request.failure()?.errorText ?? "Request failed";
      this.emit({
        type: "network",
        timestamp: new Date().toISOString(),
        title: `${captured.method} ${captured.url} · failed`,
        detail: `${failure} · ${durationMs} ms`,
        data: {
          method: captured.method,
          url: captured.url,
          durationMs,
          error: failure,
          resourceType: captured.resourceType,
        },
      });
    });

    page.on("console", (message) => {
      if (message.type() !== "error" && message.type() !== "warning") {
        return;
      }
      const level = message.type() === "warning" ? "Warning" : "Error";
      const text = message.text().slice(0, MAX_CONSOLE_MESSAGE_LENGTH);
      this.emit({
        type: "console",
        timestamp: new Date().toISOString(),
        title: `Console ${level}`,
        detail: text,
        data: { level: level.toLowerCase(), message: text },
      });
    });

    page.on("pageerror", (error) => {
      const message = error.message.slice(0, MAX_CONSOLE_MESSAGE_LENGTH);
      this.emit({
        type: "console",
        timestamp: new Date().toISOString(),
        title: "Uncaught JavaScript exception",
        detail: message,
        data: { level: "error", message },
      });
    });

    page.on("load", () => {
      void this.recordPageLoad(page);
    });
  }

  private async bindInteractionTracking(
    context: BrowserContext,
  ): Promise<void> {
    const bindingName = `__exploraInteraction_${randomUUID().replace(/-/g, "")}`;
    await context.exposeBinding(bindingName, (_source, payload: string) => {
      try {
        const interaction = JSON.parse(payload) as {
          action?: unknown;
          fieldName?: unknown;
          pageUrl?: unknown;
        };
        if (
          typeof interaction.action !== "string" ||
          typeof interaction.fieldName !== "string"
        ) {
          return;
        }
        const fieldName = interaction.fieldName
          .slice(0, MAX_INTERACTION_FIELD_LENGTH)
          .replace(/\s+/g, " ");
        const pageUrl =
          typeof interaction.pageUrl === "string"
            ? routeFromUrl(interaction.pageUrl)
            : "";
        this.emit({
          type: "interaction",
          timestamp: new Date().toISOString(),
          title: `User ${interaction.action} · ${fieldName}`,
          detail: pageUrl || undefined,
          data: {
            interactionType: interaction.action,
            fieldName,
            pageUrl,
          },
        });
      } catch {
        this.emit({
          type: "console",
          timestamp: new Date().toISOString(),
          title: "Browser interaction tracking error",
          detail: "Could not read interaction metadata from the page.",
          data: { level: "warning" },
        });
      }
    });
    await context.addInitScript({
      content: interactionTrackingSource(bindingName),
    });
  }

  private async recordPageLoad(page: Page): Promise<void> {
    try {
      const timing = await page.evaluate<number>(
        `performance.getEntriesByType("navigation")[0]?.loadEventEnd ?? 0`,
      );
      if (!timing) {
        return;
      }
      const url = routeFromUrl(page.url());
      const durationMs = Math.round(timing);
      this.emit({
        type: "performance",
        timestamp: new Date().toISOString(),
        title: `Page load: ${url}`,
        detail: `${durationMs} ms`,
        data: { metric: "page-load", url, durationMs },
      });
    } catch {
      this.emit({
        type: "console",
        timestamp: new Date().toISOString(),
        title: "Page timing unavailable",
        detail: "Could not read page-load performance data.",
        data: { level: "warning" },
      });
    }
  }

  private async handleUnexpectedDisconnect(browser: Browser): Promise<void> {
    if (this.browser !== browser) {
      return;
    }
    const page = this.page;
    const recording = page?.video();
    const durationMs = Math.max(0, Date.now() - this.recordingStartedAt);
    this.browser = undefined;
    this.context = undefined;
    this.page = undefined;
    this.captureEnabled = false;
    this.requests.clear();
    try {
      if (recording) {
        this.completedRecording = {
          path: await recording.path(),
          durationMs,
        };
      }
    } catch (error) {
      this.onEvent?.({
        type: "console",
        timestamp: new Date().toISOString(),
        title: "Session recording could not be finalized",
        detail: errorMessage(error),
        data: { level: "error" },
      });
    } finally {
      this.onChromeClosed?.();
      this.onChromeClosed = undefined;
      this.onEvent = undefined;
    }
  }

  private emitNetworkEvent(
    request: NetworkRequest,
    completedAt: number,
    status: number | undefined,
  ): void {
    const durationMs = Math.max(0, completedAt - request.startedAt);
    this.emit({
      type: "network",
      timestamp: new Date().toISOString(),
      title: `${request.method} ${request.url}${status === undefined ? "" : ` · ${status}`}`,
      detail: `${durationMs} ms`,
      data: {
        method: request.method,
        url: request.url,
        status,
        durationMs,
        resourceType: request.resourceType,
      },
    });
  }

  private emit(event: CapturedBrowserEvent): void {
    if (this.captureEnabled) {
      this.onEvent?.(event);
    }
  }
}

export function routeFromUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.origin === "null") {
      url.search = "";
      url.hash = "";
      return url.href.slice(0, 500);
    }
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return value.slice(0, 500);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
