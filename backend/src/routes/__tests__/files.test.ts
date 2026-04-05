import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { VersionManager } from "../../core/version-manager.js";
import type { Express } from "express";

// ---------------------------------------------------------------------------
// Fresh app per test
// ---------------------------------------------------------------------------

let app: Express;
let vm: VersionManager;

beforeEach(() => {
  vm = new VersionManager();
  app = createApp(vm);
});

/** Shorthand for creating a file via the API. */
function createFile(id: string, content: string) {
  return request(app)
    .post("/api/files")
    .send({ id, content });
}

// ---------------------------------------------------------------------------
// POST /api/files — create
// ---------------------------------------------------------------------------

describe("POST /api/files", () => {
  it("creates a file and returns 201", async () => {
    const res = await createFile("f1", "hello\nworld");

    expect(res.status).toBe(201);
    expect(res.body.id).toBe("f1");
    expect(res.body.version).toBe(0);
    expect(res.body.content).toBe("hello\nworld");
  });

  it("returns 409 for duplicate file id", async () => {
    await createFile("f1", "a");
    const res = await createFile("f1", "b");

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it("returns 400 when id is missing", async () => {
    const res = await request(app)
      .post("/api/files")
      .send({ content: "a" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/id/i);
  });

  it("returns 400 when content is missing", async () => {
    const res = await request(app)
      .post("/api/files")
      .send({ id: "f1" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/content/i);
  });

  it("returns 400 when id is empty string", async () => {
    const res = await request(app)
      .post("/api/files")
      .send({ id: "  ", content: "a" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for path traversal in id", async () => {
    const res = await request(app)
      .post("/api/files")
      .send({ id: "../../etc/passwd", content: "a" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for slashes in id", async () => {
    const res = await request(app)
      .post("/api/files")
      .send({ id: "dir/file.txt", content: "a" });

    expect(res.status).toBe(400);
  });

  it("accepts valid filenames with dots, dashes, spaces", async () => {
    const res = await createFile("my-file v2.0.txt", "content");
    expect(res.status).toBe(201);
  });
});

// ---------------------------------------------------------------------------
// GET /api/files/:id
// ---------------------------------------------------------------------------

describe("GET /api/files/:id", () => {
  it("returns current content and metadata", async () => {
    await createFile("f1", "line0\nline1");

    const res = await request(app).get("/api/files/f1");

    expect(res.status).toBe(200);
    expect(res.body.id).toBe("f1");
    expect(res.body.version).toBe(0);
    expect(res.body.content).toBe("line0\nline1");
    expect(res.body.lineCount).toBe(2);
    expect(res.body.totalVersions).toBe(1);
  });

  it("returns 404 for unknown file", async () => {
    const res = await request(app).get("/api/files/nope");

    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });
});

// ---------------------------------------------------------------------------
// GET /api/files/:id/versions
// ---------------------------------------------------------------------------

describe("GET /api/files/:id/versions", () => {
  it("lists all version metadata", async () => {
    await createFile("f1", "a\nb");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "A" });

    const res = await request(app).get("/api/files/f1/versions");

    expect(res.status).toBe(200);
    expect(res.body.versions).toHaveLength(2);
    expect(res.body.versions[0].version).toBe(0);
    expect(res.body.versions[1].version).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// GET /api/files/:id/versions/:num
// ---------------------------------------------------------------------------

describe("GET /api/files/:id/versions/:num", () => {
  it("returns content at a specific version", async () => {
    await createFile("f1", "original");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "modified" });

    const res = await request(app).get("/api/files/f1/versions/0");

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("original");
    expect(res.body.version).toBe(0);
  });

  it("returns 400 for non-integer version", async () => {
    await createFile("f1", "a");
    const res = await request(app).get("/api/files/f1/versions/abc");

    expect(res.status).toBe(400);
  });

  it("returns 400 for out-of-range version", async () => {
    await createFile("f1", "a");
    const res = await request(app).get("/api/files/f1/versions/99");

    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// POST /api/files/:id/edit
// ---------------------------------------------------------------------------

describe("POST /api/files/:id/edit", () => {
  it("applies an update edit", async () => {
    await createFile("f1", "a\nb\nc");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 1, content: "B" });

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("a\nB\nc");
    expect(res.body.version).toBe(1);
  });

  it("applies an insert edit", async () => {
    await createFile("f1", "a\nc");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "insert", line: 1, content: "b" });

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("a\nb\nc");
  });

  it("applies a delete edit", async () => {
    await createFile("f1", "a\nb\nc");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "delete", line: 1 });

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("a\nc");
  });

  it("returns 400 for invalid type", async () => {
    await createFile("f1", "a");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "rename", line: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/type/i);
  });

  it("returns 400 when line is missing", async () => {
    await createFile("f1", "a");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", content: "A" });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/line/i);
  });

  it("returns 400 when content is missing for update", async () => {
    await createFile("f1", "a");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/content/i);
  });

  it("returns 400 for out-of-range line index", async () => {
    await createFile("f1", "a");

    const res = await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 99, content: "X" });

    expect(res.status).toBe(400);
  });

  it("returns 404 for unknown file", async () => {
    const res = await request(app)
      .post("/api/files/nope/edit")
      .send({ type: "update", line: 0, content: "X" });

    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// POST /api/files/:id/undo
// ---------------------------------------------------------------------------

describe("POST /api/files/:id/undo", () => {
  it("undoes the last edit", async () => {
    await createFile("f1", "original");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "modified" });

    const res = await request(app).post("/api/files/f1/undo");

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("original");
  });

  it("returns 400 when nothing to undo", async () => {
    await createFile("f1", "a");
    const res = await request(app).post("/api/files/f1/undo");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/nothing to undo/i);
  });
});

// ---------------------------------------------------------------------------
// POST /api/files/:id/redo
// ---------------------------------------------------------------------------

describe("POST /api/files/:id/redo", () => {
  it("redoes after undo", async () => {
    await createFile("f1", "a");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "b" });
    await request(app).post("/api/files/f1/undo");

    const res = await request(app).post("/api/files/f1/redo");

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("b");
  });

  it("returns 400 when nothing to redo", async () => {
    await createFile("f1", "a");
    const res = await request(app).post("/api/files/f1/redo");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/nothing to redo/i);
  });
});

// ---------------------------------------------------------------------------
// POST /api/files/:id/restore
// ---------------------------------------------------------------------------

describe("POST /api/files/:id/restore", () => {
  it("restores to a previous version", async () => {
    await createFile("f1", "v0");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "v1" });
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "v2" });

    const res = await request(app)
      .post("/api/files/f1/restore")
      .send({ version: 0 });

    expect(res.status).toBe(200);
    expect(res.body.content).toBe("v0");
    expect(res.body.restoredFrom).toBe(0);
  });

  it("allows undo after restore (undo stack rebuilt)", async () => {
    await createFile("f1", "v0");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "v1" });
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 0, content: "v2" });

    await request(app)
      .post("/api/files/f1/restore")
      .send({ version: 1 });

    // Should be able to undo back through the restored history
    const undo1 = await request(app).post("/api/files/f1/undo");
    expect(undo1.body.content).toBe("v1");

    const undo2 = await request(app).post("/api/files/f1/undo");
    expect(undo2.body.content).toBe("v0");
  });

  it("returns 400 for invalid version", async () => {
    await createFile("f1", "a");
    const res = await request(app)
      .post("/api/files/f1/restore")
      .send({ version: "abc" });

    expect(res.status).toBe(400);
  });

  it("returns 400 for out-of-range version", async () => {
    await createFile("f1", "a");
    const res = await request(app)
      .post("/api/files/f1/restore")
      .send({ version: 99 });

    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// GET /api/files/:id/diff?v1=X&v2=Y
// ---------------------------------------------------------------------------

describe("GET /api/files/:id/diff", () => {
  it("diffs two versions", async () => {
    await createFile("f1", "a\nb\nc\nd");
    await request(app)
      .post("/api/files/f1/edit")
      .send({ type: "update", line: 1, content: "B" });

    const res = await request(app).get("/api/files/f1/diff?v1=0&v2=1");

    expect(res.status).toBe(200);
    expect(res.body.identical).toBe(false);
    expect(res.body.changes.length).toBeGreaterThan(0);
    expect(res.body.changes[0]).toMatchObject({
      lineNumber: 1,
      type: "modified",
      oldValue: "b",
      newValue: "B",
    });
  });

  it("returns identical=true for same version", async () => {
    await createFile("f1", "a\nb");
    const res = await request(app).get("/api/files/f1/diff?v1=0&v2=0");

    expect(res.status).toBe(200);
    expect(res.body.identical).toBe(true);
    expect(res.body.changes).toEqual([]);
  });

  it("returns 400 when v1/v2 are missing", async () => {
    await createFile("f1", "a");
    const res = await request(app).get("/api/files/f1/diff");

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/v1.*v2/i);
  });

  it("returns 400 for non-integer v1", async () => {
    await createFile("f1", "a");
    const res = await request(app).get("/api/files/f1/diff?v1=abc&v2=0");

    expect(res.status).toBe(400);
  });

  it("returns 400 for out-of-range version in diff", async () => {
    await createFile("f1", "a");
    const res = await request(app).get("/api/files/f1/diff?v1=0&v2=99");

    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// End-to-end workflow
// ---------------------------------------------------------------------------

describe("end-to-end workflow", () => {
  it("create → edit → undo → redo → restore → diff", async () => {
    // Create
    const c = await createFile("doc", "line0\nline1\nline2");
    expect(c.status).toBe(201);

    // Edit: update line 1
    const e1 = await request(app)
      .post("/api/files/doc/edit")
      .send({ type: "update", line: 1, content: "LINE1" });
    expect(e1.body.version).toBe(1);

    // Edit: insert at line 3
    const e2 = await request(app)
      .post("/api/files/doc/edit")
      .send({ type: "insert", line: 3, content: "line3" });
    expect(e2.body.content).toBe("line0\nLINE1\nline2\nline3");

    // Undo → back to version 1
    const u1 = await request(app).post("/api/files/doc/undo");
    expect(u1.body.content).toBe("line0\nLINE1\nline2");

    // Redo → forward to version 2
    const r1 = await request(app).post("/api/files/doc/redo");
    expect(r1.body.content).toBe("line0\nLINE1\nline2\nline3");

    // Restore to version 0
    const rest = await request(app)
      .post("/api/files/doc/restore")
      .send({ version: 0 });
    expect(rest.body.content).toBe("line0\nline1\nline2");

    // Diff between version 0 and version 1
    const d = await request(app).get("/api/files/doc/diff?v1=0&v2=1");
    expect(d.body.identical).toBe(false);
    expect(d.body.changes).toContainEqual(
      expect.objectContaining({ lineNumber: 1, type: "modified" }),
    );

    // Versions list should have entries for all operations
    const v = await request(app).get("/api/files/doc/versions");
    expect(v.body.versions.length).toBeGreaterThanOrEqual(5);
  });
});
