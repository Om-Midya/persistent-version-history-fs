import type { VersionMeta, DiffEntry } from "./types";

const BASE = "/api/files";

class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const body = await res.json();
  if (!res.ok) throw new ApiError(res.status, body.error ?? "Unknown error");
  return body as T;
}

// -- Endpoints ---------------------------------------------------------------

export function createFile(id: string, content: string) {
  return request<{ id: string; version: number; content: string }>(BASE, {
    method: "POST",
    body: JSON.stringify({ id, content }),
  });
}

export function getFile(id: string) {
  return request<{
    id: string;
    version: number;
    content: string;
    lineCount: number;
    totalVersions: number;
  }>(`${BASE}/${encodeURIComponent(id)}`);
}

export function getVersions(id: string) {
  return request<{ id: string; versions: VersionMeta[] }>(
    `${BASE}/${encodeURIComponent(id)}/versions`,
  );
}

export function getVersion(id: string, num: number) {
  return request<{ id: string; version: number; content: string }>(
    `${BASE}/${encodeURIComponent(id)}/versions/${num}`,
  );
}

export function editFile(
  id: string,
  type: "update" | "insert" | "delete",
  line: number,
  content?: string,
) {
  return request<{ id: string; version: number; content: string }>(
    `${BASE}/${encodeURIComponent(id)}/edit`,
    {
      method: "POST",
      body: JSON.stringify({ type, line, content }),
    },
  );
}

export function undo(id: string) {
  return request<{ id: string; version: number; content: string }>(
    `${BASE}/${encodeURIComponent(id)}/undo`,
    { method: "POST" },
  );
}

export function redo(id: string) {
  return request<{ id: string; version: number; content: string }>(
    `${BASE}/${encodeURIComponent(id)}/redo`,
    { method: "POST" },
  );
}

export function restoreVersion(id: string, version: number) {
  return request<{
    id: string;
    version: number;
    restoredFrom: number;
    content: string;
  }>(`${BASE}/${encodeURIComponent(id)}/restore`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
}

export function diff(id: string, v1: number, v2: number) {
  return request<{
    id: string;
    v1: number;
    v2: number;
    changes: DiffEntry[];
    identical: boolean;
  }>(`${BASE}/${encodeURIComponent(id)}/diff?v1=${v1}&v2=${v2}`);
}

export { ApiError };
