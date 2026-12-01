export type SessionStatus = "running" | "paused" | "finished";

export type EventType =
  | "session"
  | "note"
  | "screenshot"
  | "recording"
  | "network"
  | "console"
  | "performance"
  | "interaction";

export interface TimelineEvent {
  id: string;
  timestamp: string;
  type: EventType;
  title: string;
  detail?: string;
  data?: Record<string, unknown>;
}

export type NoteType = "observation" | "bug" | "question";

export interface SessionNote {
  id: string;
  timestamp: string;
  type: NoteType;
  text: string;
  screenshotId?: string;
}

export interface SessionScreenshot {
  id: string;
  timestamp: string;
  filename: string;
  noteId?: string;
}

export interface SessionRecording {
  id: string;
  timestamp: string;
  filename: string;
  durationMs: number;
}

export interface SessionData {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  status: SessionStatus;
  folderPath: string;
  initialUrl?: string;
  recordingEnabled: boolean;
  networkCaptureEnabled: boolean;
  notes: SessionNote[];
  screenshots: SessionScreenshot[];
  recordings: SessionRecording[];
  events: TimelineEvent[];
}

export interface CapturedBrowserEvent {
  type: "network" | "console" | "performance" | "interaction";
  timestamp: string;
  title: string;
  detail?: string;
  data?: Record<string, unknown>;
}
