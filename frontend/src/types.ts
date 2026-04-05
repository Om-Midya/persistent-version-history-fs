export interface VersionMeta {
  version: number;
  timestamp: number;
  editOp: EditOp | null;
  summary: string;
}

export type EditOp =
  | { type: "update"; lineIndex: number; newValue: string }
  | { type: "insert"; lineIndex: number; value: string }
  | { type: "delete"; lineIndex: number };

export interface DiffEntry {
  lineNumber: number;
  type: "added" | "removed" | "modified";
  oldValue?: string;
  newValue?: string;
}

export interface FileInfo {
  id: string;
  version: number;
  content: string;
  lineCount: number;
  totalVersions: number;
}

export interface Toast {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}
