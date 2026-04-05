import { describe, it, expect, beforeEach } from "vitest";
import { VersionManager } from "../version-manager.js";

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let vm: VersionManager;

beforeEach(() => {
  vm = new VersionManager();
});

// ---------------------------------------------------------------------------
// createFile
// ---------------------------------------------------------------------------

describe("VersionManager.createFile", () => {
  it("creates a file and retrieves version 0", () => {
    vm.createFile("f1", "hello\nworld");
    expect(vm.getVersion("f1", 0)).toBe("hello\nworld");
    expect(vm.getLatestVersion("f1")).toBe(0);
  });

  it("handles empty content", () => {
    vm.createFile("empty", "");
    expect(vm.getVersion("empty", 0)).toBe("");
  });

  it("throws on duplicate fileId", () => {
    vm.createFile("f1", "a");
    expect(() => vm.createFile("f1", "b")).toThrow();
  });

  it("throws on unknown fileId", () => {
    expect(() => vm.getVersion("nope", 0)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// editFile
// ---------------------------------------------------------------------------

describe("VersionManager.editFile", () => {
  it("applies an update operation", () => {
    vm.createFile("f1", "a\nb\nc");
    vm.editFile("f1", { type: "update", lineIndex: 1, newValue: "B" });

    expect(vm.getCurrentContent("f1")).toBe("a\nB\nc");
    expect(vm.getLatestVersion("f1")).toBe(1);
    // Version 0 is untouched
    expect(vm.getVersion("f1", 0)).toBe("a\nb\nc");
  });

  it("applies an insert operation", () => {
    vm.createFile("f1", "a\nc");
    vm.editFile("f1", { type: "insert", lineIndex: 1, value: "b" });

    expect(vm.getCurrentContent("f1")).toBe("a\nb\nc");
  });

  it("applies a delete operation", () => {
    vm.createFile("f1", "a\nb\nc");
    vm.editFile("f1", { type: "delete", lineIndex: 1 });

    expect(vm.getCurrentContent("f1")).toBe("a\nc");
  });

  it("old versions remain accessible after multiple edits (persistence)", () => {
    vm.createFile("f1", "line0\nline1\nline2");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "ZERO" });
    vm.editFile("f1", { type: "insert", lineIndex: 3, value: "line3" });
    vm.editFile("f1", { type: "delete", lineIndex: 1 });

    expect(vm.getVersion("f1", 0)).toBe("line0\nline1\nline2");
    expect(vm.getVersion("f1", 1)).toBe("ZERO\nline1\nline2");
    expect(vm.getVersion("f1", 2)).toBe("ZERO\nline1\nline2\nline3");
    expect(vm.getVersion("f1", 3)).toBe("ZERO\nline2\nline3");
  });
});

// ---------------------------------------------------------------------------
// undo
// ---------------------------------------------------------------------------

describe("VersionManager.undo", () => {
  it("undoes the last edit", () => {
    vm.createFile("f1", "a\nb\nc");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });

    const result = vm.undo("f1");
    expect(result).toBe("a\nb\nc");
  });

  it("supports multiple undos", () => {
    vm.createFile("f1", "a\nb\nc");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });
    vm.editFile("f1", { type: "update", lineIndex: 1, newValue: "B" });
    vm.editFile("f1", { type: "update", lineIndex: 2, newValue: "C" });

    // v0=a,b,c → v1=A,b,c → v2=A,B,c → v3=A,B,C
    // undo pops 2 → v2 content
    expect(vm.undo("f1")).toBe("A\nB\nc");
    // undo pops 1 → v1 content
    expect(vm.undo("f1")).toBe("A\nb\nc");
    // undo pops 0 → v0 content
    expect(vm.undo("f1")).toBe("a\nb\nc");
    expect(vm.undo("f1")).toBeNull();
  });

  it("undoes through three edits correctly", () => {
    vm.createFile("f1", "a\nb\nc");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });
    vm.editFile("f1", { type: "update", lineIndex: 1, newValue: "B" });
    vm.editFile("f1", { type: "update", lineIndex: 2, newValue: "C" });

    expect(vm.undo("f1")).toBe("A\nB\nc"); // back to v2
    expect(vm.undo("f1")).toBe("A\nb\nc"); // back to v1
    expect(vm.undo("f1")).toBe("a\nb\nc"); // back to v0
  });

  it("returns null when nothing to undo", () => {
    vm.createFile("f1", "a");
    expect(vm.undo("f1")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// redo
// ---------------------------------------------------------------------------

describe("VersionManager.redo", () => {
  it("redoes a previously undone edit", () => {
    vm.createFile("f1", "a\nb");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });

    vm.undo("f1"); // back to "a\nb"
    const result = vm.redo("f1");
    expect(result).toBe("A\nb");
  });

  it("returns null when nothing to redo", () => {
    vm.createFile("f1", "a");
    expect(vm.redo("f1")).toBeNull();
  });

  it("clears redo stack on new edit", () => {
    vm.createFile("f1", "a\nb");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });

    vm.undo("f1"); // can redo
    vm.editFile("f1", { type: "update", lineIndex: 1, newValue: "B" }); // clears redo

    expect(vm.redo("f1")).toBeNull();
  });

  it("supports undo-redo-undo cycle", () => {
    vm.createFile("f1", "a");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "b" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "c" });

    expect(vm.undo("f1")).toBe("b"); // back to v1
    expect(vm.redo("f1")).toBe("c"); // forward to v2
    expect(vm.undo("f1")).toBe("b"); // back again
    expect(vm.undo("f1")).toBe("a"); // back to v0
  });
});

// ---------------------------------------------------------------------------
// restoreVersion + undo stack rebuild
// ---------------------------------------------------------------------------

describe("VersionManager.restoreVersion", () => {
  it("restores to a specific version", () => {
    vm.createFile("f1", "v0");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v1" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v2" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v3" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v4" });

    const result = vm.restoreVersion("f1", 2);
    expect(result).toBe("v2");
    expect(vm.getCurrentContent("f1")).toBe("v2");
  });

  it("rebuilds the undo stack to [0, 1, ..., N]", () => {
    vm.createFile("f1", "v0");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v1" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v2" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v3" });
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v4" });

    vm.restoreVersion("f1", 2);

    // Undo stack is [0, 1, 2], so we can undo through restored history:
    expect(vm.undo("f1")).toBe("v2"); // undo to version 2
    expect(vm.undo("f1")).toBe("v1"); // undo to version 1
    expect(vm.undo("f1")).toBe("v0"); // undo to version 0
    expect(vm.undo("f1")).toBeNull(); // stack empty
  });

  it("clears the redo stack", () => {
    vm.createFile("f1", "v0");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "v1" });

    vm.undo("f1"); // redo stack now has something
    vm.restoreVersion("f1", 0);

    expect(vm.redo("f1")).toBeNull();
  });

  it("throws on invalid version number", () => {
    vm.createFile("f1", "a");
    expect(() => vm.restoreVersion("f1", -1)).toThrow(RangeError);
    expect(() => vm.restoreVersion("f1", 1)).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// diffVersions
// ---------------------------------------------------------------------------

describe("VersionManager.diffVersions", () => {
  it("diffs two versions of the same file", () => {
    vm.createFile("f1", "a\nb\nc\nd");
    vm.editFile("f1", { type: "update", lineIndex: 1, newValue: "B" });
    vm.editFile("f1", { type: "update", lineIndex: 3, newValue: "D" });

    const diff = vm.diffVersions("f1", 0, 2);
    expect(diff).toContainEqual(
      expect.objectContaining({ lineNumber: 1, type: "modified" }),
    );
    expect(diff).toContainEqual(
      expect.objectContaining({ lineNumber: 3, type: "modified" }),
    );
  });

  it("returns empty diff for same version", () => {
    vm.createFile("f1", "a\nb");
    expect(vm.diffVersions("f1", 0, 0)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// getHistory
// ---------------------------------------------------------------------------

describe("VersionManager.getHistory", () => {
  it("returns metadata for all versions", () => {
    vm.createFile("f1", "a\nb");
    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });
    vm.editFile("f1", { type: "insert", lineIndex: 2, value: "c" });

    const history = vm.getHistory("f1");
    expect(history).toHaveLength(3);
    expect(history[0].version).toBe(0);
    expect(history[0].editOp).toBeNull();
    expect(history[1].version).toBe(1);
    expect(history[1].editOp?.type).toBe("update");
    expect(history[2].version).toBe(2);
    expect(history[2].editOp?.type).toBe("insert");
  });

  it("returns a defensive copy", () => {
    vm.createFile("f1", "a");
    const h1 = vm.getHistory("f1");
    const h2 = vm.getHistory("f1");
    expect(h1).not.toBe(h2);
    expect(h1).toEqual(h2);
  });
});

// ---------------------------------------------------------------------------
// Multiple files (isolation)
// ---------------------------------------------------------------------------

describe("VersionManager — multi-file isolation", () => {
  it("edits to one file don't affect another", () => {
    vm.createFile("f1", "aaa");
    vm.createFile("f2", "bbb");

    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "AAA" });

    expect(vm.getCurrentContent("f1")).toBe("AAA");
    expect(vm.getCurrentContent("f2")).toBe("bbb");
  });

  it("undo on one file doesn't affect another", () => {
    vm.createFile("f1", "a");
    vm.createFile("f2", "b");

    vm.editFile("f1", { type: "update", lineIndex: 0, newValue: "A" });
    vm.editFile("f2", { type: "update", lineIndex: 0, newValue: "B" });

    vm.undo("f1");

    expect(vm.getCurrentContent("f1")).toBe("a");
    expect(vm.getCurrentContent("f2")).toBe("B");
  });
});
