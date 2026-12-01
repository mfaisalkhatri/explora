import * as fs from "node:fs/promises";
import * as path from "node:path";
import { zipSync } from "fflate";
import { createNotesDocx } from "./notesDocx";
import type { SessionData } from "./types";

export async function createSessionArchive(
  session: SessionData,
  bugReport: string,
): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  await addFilesRecursively(session.folderPath, session.folderPath, files);

  const events = [...session.events].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
  const transactions = events
    .filter(
      (event) =>
        event.type === "network" && isApiResourceType(event.data?.resourceType),
    )
    .map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      method: event.data?.method ?? null,
      url: event.data?.url ?? null,
      status: event.data?.status ?? null,
      durationMs: event.data?.durationMs ?? null,
      resourceType: event.data?.resourceType ?? null,
      error: event.data?.error ?? null,
      title: event.title,
    }));

  files["session.json"] = encodeJson(session);
  files["transactions.json"] = encodeJson(transactions);
  files["timeline.json"] = encodeJson(events);
  files["notes.docx"] = await createNotesDocx(session);
  files["session_report.md"] = new TextEncoder().encode(bugReport);
  return zipSync(files, { level: 6 });
}

function isApiResourceType(value: unknown): boolean {
  return (
    typeof value === "string" &&
    (value.toLowerCase() === "xhr" || value.toLowerCase() === "fetch")
  );
}

async function addFilesRecursively(
  root: string,
  current: string,
  files: Record<string, Uint8Array>,
): Promise<void> {
  const entries = await fs.readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(current, entry.name);
    if (entry.isDirectory()) {
      await addFilesRecursively(root, absolutePath, files);
    } else if (entry.isFile()) {
      const archivePath = path
        .relative(root, absolutePath)
        .split(path.sep)
        .join("/");
      files[archivePath] = await fs.readFile(absolutePath);
    }
  }
}

function encodeJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);
}
