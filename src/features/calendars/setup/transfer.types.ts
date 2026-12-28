export type ColumnField =
  | "title"
  | "start"
  | "startTime"
  | "end"
  | "endTime"
  | "allDay"
  | "location"
  | "description"
  | "repeats"
  | "timeZone"
  | "uid";

export type ImportMapping = Record<ColumnField, number | null> & {
  dateOrder: "dayFirst" | "monthFirst";
};

export interface OpenedImport {
  token: string;
  name: string | null;
  table: { headers: string[]; rows: string[][]; mapping: ImportMapping } | null;
}

export interface ImportedEvent {
  title: string;
  allDay: boolean;
  startsAt: string;
  endsAt: string;
  repeats: boolean;
  state: "new" | "existing" | "similar";
}

export interface ImportPreview {
  newCount: number;
  existingCount: number;
  similarCount: number;
  guestCount: number;
  skippedCount: number;
  skipped: { label: string; reason: string }[];
  events: ImportedEvent[];
  synced: boolean;
}

interface ImportRequest {
  token: string;
  calendarId: string;
  mapping: ImportMapping | null;
  includeSimilar: boolean;
  confirmedUpload: boolean;
}

export type ExportFormat = "ics" | "csv";

export interface ExportResult {
  file: string;
  count: number;
  skipped: number;
  unsent: number;
}

export interface TransferRepository {
  open(file: File): Promise<OpenedImport>;
  preview(request: Pick<ImportRequest, "token" | "calendarId" | "mapping">): Promise<ImportPreview>;
  confirm(request: ImportRequest): Promise<{ imported: number; skipped: number }>;
  close(): Promise<void>;
  exportCalendar(calendarId: string, format: ExportFormat): Promise<ExportResult>;
}
