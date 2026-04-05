/**
 * REST API routes for the versioned filesystem.
 *
 * All routes are mounted under `/api/files`. State is managed by a
 * {@link VersionManager} instance (in-memory, no database).
 *
 * Use {@link createFilesRouter} to get a router bound to a specific
 * VersionManager (useful for testing with isolated state).
 *
 * Error mapping:
 *   - VersionManager "File not found" → 404
 *   - VersionManager "File already exists" → 409
 *   - RangeError (bad version / line index) → 400
 *   - Request validation failures → 400
 *
 * Express 5 catches async errors automatically — no manual try/catch needed
 * in route handlers.
 *
 * @module
 */

import { Router, type Request, type Response, type NextFunction } from "express";
import { VersionManager } from "../core/version-manager.js";
import type { EditOp } from "../core/types.js";

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/** Return a 400 JSON response. */
function badRequest(res: Response, error: string, details?: string): void {
  res.status(400).json({ error, ...(details !== undefined && { details }) });
}

/** Parse a string as a non-negative integer. Returns NaN on failure. */
function parseNonNegInt(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") return NaN;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) return NaN;
  return n;
}

/**
 * Extract a single string from an Express 5 param/query value.
 * Express 5 types route params as `string | string[]`; named params (`:id`)
 * are always scalar, so we take the first element if it's an array.
 */
function str(v: string | string[]): string {
  return Array.isArray(v) ? v[0] : v;
}

/** Reject file IDs with path traversal, control chars, or empty after trim. */
const INVALID_ID_PATTERN = /[\/\\<>:"|?*\x00-\x1f]/;
function isValidFileId(id: string): boolean {
  const trimmed = id.trim();
  if (trimmed.length === 0 || trimmed.length > 255) return false;
  if (INVALID_ID_PATTERN.test(trimmed)) return false;
  if (trimmed === "." || trimmed === "..") return false;
  return true;
}

// ---------------------------------------------------------------------------
// Error-handling middleware
// ---------------------------------------------------------------------------

/**
 * Maps domain errors to HTTP status codes.
 * Must be mounted *after* all route handlers on the router.
 */
function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  if (err.message.startsWith("File not found")) {
    res.status(404).json({ error: err.message });
    return;
  }

  if (err.message.startsWith("File already exists")) {
    res.status(409).json({ error: err.message });
    return;
  }

  if (err instanceof RangeError) {
    res.status(400).json({ error: err.message });
    return;
  }

  console.error("Unhandled error in files router:", err);
  res.status(500).json({ error: "Internal server error" });
}

// ---------------------------------------------------------------------------
// Router factory
// ---------------------------------------------------------------------------

/**
 * Create a files router bound to the given {@link VersionManager}.
 *
 * @param vm — the VersionManager instance that holds all file state
 * @returns an Express Router with all `/api/files` endpoints
 */
export function createFilesRouter(vm: VersionManager): Router {
  const router = Router();

  // ---- POST /api/files — create a file -----------------------------------

  router.post("/", (req: Request, res: Response) => {
    const { id, content } = req.body as Record<string, unknown>;

    if (typeof id !== "string" || !isValidFileId(id)) {
      return badRequest(
        res,
        "Missing or invalid field: id",
        "id must be a non-empty string without path separators or special characters",
      );
    }
    if (typeof content !== "string") {
      return badRequest(res, "Missing or invalid field: content", "content must be a string");
    }

    vm.createFile(id, content);

    res.status(201).json({
      id,
      version: vm.getLatestVersion(id),
      content: vm.getCurrentContent(id),
      message: "File created",
    });
  });

  // ---- GET /api/files/:id — current content + metadata -------------------

  router.get("/:id", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const version = vm.getLatestVersion(fileId);
    const content = vm.getCurrentContent(fileId);
    const history = vm.getHistory(fileId);

    res.json({
      id: fileId,
      version,
      content,
      lineCount: content === "" ? 0 : content.split("\n").length,
      totalVersions: history.length,
    });
  });

  // ---- GET /api/files/:id/versions — list all versions -------------------

  router.get("/:id/versions", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    res.json({ id: fileId, versions: vm.getHistory(fileId) });
  });

  // ---- GET /api/files/:id/versions/:num — content at specific version ----

  router.get("/:id/versions/:num", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const num = parseNonNegInt(str(req.params.num));
    if (Number.isNaN(num)) {
      return badRequest(res, "Invalid version number", "version must be a non-negative integer");
    }

    res.json({
      id: fileId,
      version: num,
      content: vm.getVersion(fileId, num),
    });
  });

  // ---- POST /api/files/:id/edit — apply an edit --------------------------

  router.post("/:id/edit", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const body = req.body as Record<string, unknown>;
    const { type } = body;

    if (type !== "update" && type !== "insert" && type !== "delete") {
      return badRequest(
        res,
        "Invalid or missing field: type",
        'type must be "update", "insert", or "delete"',
      );
    }

    const line = parseNonNegInt(body.line);
    if (Number.isNaN(line)) {
      return badRequest(res, "Invalid or missing field: line", "line must be a non-negative integer");
    }

    let op: EditOp;

    switch (type) {
      case "update": {
        if (typeof body.content !== "string") {
          return badRequest(res, "Missing field: content", "content is required for update operations");
        }
        op = { type: "update", lineIndex: line, newValue: body.content };
        break;
      }
      case "insert": {
        if (typeof body.content !== "string") {
          return badRequest(res, "Missing field: content", "content is required for insert operations");
        }
        op = { type: "insert", lineIndex: line, value: body.content };
        break;
      }
      case "delete": {
        op = { type: "delete", lineIndex: line };
        break;
      }
    }

    vm.editFile(fileId, op);

    res.json({
      id: fileId,
      version: vm.getLatestVersion(fileId),
      content: vm.getCurrentContent(fileId),
    });
  });

  // ---- POST /api/files/:id/undo -----------------------------------------

  router.post("/:id/undo", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const result = vm.undo(fileId);

    if (result === null) {
      return badRequest(res, "Nothing to undo");
    }

    res.json({
      id: fileId,
      version: vm.getLatestVersion(fileId),
      content: result,
    });
  });

  // ---- POST /api/files/:id/redo -----------------------------------------

  router.post("/:id/redo", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const result = vm.redo(fileId);

    if (result === null) {
      return badRequest(res, "Nothing to redo");
    }

    res.json({
      id: fileId,
      version: vm.getLatestVersion(fileId),
      content: result,
    });
  });

  // ---- POST /api/files/:id/restore --------------------------------------

  router.post("/:id/restore", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const version = parseNonNegInt((req.body as Record<string, unknown>).version);
    if (Number.isNaN(version)) {
      return badRequest(
        res,
        "Invalid or missing field: version",
        "version must be a non-negative integer",
      );
    }

    const content = vm.restoreVersion(fileId, version);

    res.json({
      id: fileId,
      version: vm.getLatestVersion(fileId),
      restoredFrom: version,
      content,
    });
  });

  // ---- GET /api/files/:id/diff?v1=X&v2=Y --------------------------------

  router.get("/:id/diff", (req: Request, res: Response) => {
    const fileId = str(req.params.id);
    const rawV1 = req.query.v1;
    const rawV2 = req.query.v2;

    if (rawV1 === undefined || rawV2 === undefined) {
      return badRequest(
        res,
        "Missing query parameters: v1, v2",
        "Both v1 and v2 are required",
      );
    }

    const v1 = parseNonNegInt(Array.isArray(rawV1) ? rawV1[0] : rawV1);
    const v2 = parseNonNegInt(Array.isArray(rawV2) ? rawV2[0] : rawV2);

    if (Number.isNaN(v1) || Number.isNaN(v2)) {
      return badRequest(
        res,
        "Invalid query parameters: v1, v2",
        "Both v1 and v2 must be non-negative integers",
      );
    }

    const diff = vm.diffVersions(fileId, v1, v2);

    res.json({
      id: fileId,
      v1,
      v2,
      changes: diff,
      identical: diff.length === 0,
    });
  });

  // ---- Error handler (must be last) --------------------------------------

  router.use(errorHandler);

  return router;
}

// ---------------------------------------------------------------------------
// Default export — singleton for production use
// ---------------------------------------------------------------------------

const defaultRouter = createFilesRouter(new VersionManager());
export default defaultRouter;
