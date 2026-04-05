import { describe, it, expect } from "vitest";
import { PersistentSegmentTree } from "../persistent-segment-tree.js";
import type { RootNode, TreeNode } from "../types.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Count all unique nodes reachable from a root. */
function countNodes(node: TreeNode | null, seen = new Set<TreeNode>()): number {
  if (node === null || seen.has(node)) return 0;
  seen.add(node);
  return 1 + countNodes(node.left, seen) + countNodes(node.right, seen);
}

/** Collect all node references for structural comparison. */
function collectNodeSet(node: TreeNode | null, set = new Set<TreeNode>()): Set<TreeNode> {
  if (node === null || set.has(node)) return set;
  set.add(node);
  collectNodeSet(node.left, set);
  collectNodeSet(node.right, set);
  return set;
}

// ---------------------------------------------------------------------------
// build
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.build", () => {
  it("builds an empty tree", () => {
    const root = PersistentSegmentTree.build([]);
    expect(root.root).toBeNull();
    expect(root.lineCount).toBe(0);
  });

  it("builds a single-line tree", () => {
    const root = PersistentSegmentTree.build(["hello"]);
    expect(root.lineCount).toBe(1);
    expect(PersistentSegmentTree.getAll(root)).toEqual(["hello"]);
  });

  it("builds a multi-line tree and preserves order", () => {
    const lines = ["a", "b", "c", "d", "e"];
    const root = PersistentSegmentTree.build(lines);
    expect(root.lineCount).toBe(5);
    expect(PersistentSegmentTree.getAll(root)).toEqual(lines);
  });
});

// ---------------------------------------------------------------------------
// query
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.query", () => {
  const lines = ["zero", "one", "two", "three"];
  const root = PersistentSegmentTree.build(lines);

  it("queries each line by index", () => {
    for (let i = 0; i < lines.length; i++) {
      expect(PersistentSegmentTree.query(root, i)).toBe(lines[i]);
    }
  });

  it("throws on negative index", () => {
    expect(() => PersistentSegmentTree.query(root, -1)).toThrow(RangeError);
  });

  it("throws on out-of-bounds index", () => {
    expect(() => PersistentSegmentTree.query(root, 4)).toThrow(RangeError);
  });

  it("throws on empty tree", () => {
    const empty = PersistentSegmentTree.build([]);
    expect(() => PersistentSegmentTree.query(empty, 0)).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// queryRange
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.queryRange", () => {
  const lines = ["a", "b", "c", "d", "e"];
  const root = PersistentSegmentTree.build(lines);

  it("returns correct subrange", () => {
    expect(PersistentSegmentTree.queryRange(root, 1, 4)).toEqual(["b", "c", "d"]);
  });

  it("returns empty for zero-width range", () => {
    expect(PersistentSegmentTree.queryRange(root, 2, 2)).toEqual([]);
  });

  it("returns all lines for full range", () => {
    expect(PersistentSegmentTree.queryRange(root, 0, 5)).toEqual(lines);
  });

  it("throws on invalid range", () => {
    expect(() => PersistentSegmentTree.queryRange(root, -1, 3)).toThrow(RangeError);
    expect(() => PersistentSegmentTree.queryRange(root, 0, 6)).toThrow(RangeError);
    expect(() => PersistentSegmentTree.queryRange(root, 3, 2)).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// update — path-copying & persistence
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.update", () => {
  it("returns a new root with the updated line", () => {
    const original = PersistentSegmentTree.build(["a", "b", "c", "d"]);
    const updated = PersistentSegmentTree.update(original, 2, "C");

    expect(PersistentSegmentTree.query(updated, 2)).toBe("C");
    expect(PersistentSegmentTree.getAll(updated)).toEqual(["a", "b", "C", "d"]);
  });

  it("does NOT mutate the original tree (persistence guarantee)", () => {
    const original = PersistentSegmentTree.build(["a", "b", "c", "d"]);
    const originalSnapshot = PersistentSegmentTree.getAll(original);

    PersistentSegmentTree.update(original, 0, "X");
    PersistentSegmentTree.update(original, 3, "Y");

    // Original must be untouched
    expect(PersistentSegmentTree.getAll(original)).toEqual(originalSnapshot);
  });

  it("shares subtree nodes between old and new root (structural sharing)", () => {
    const original = PersistentSegmentTree.build(["a", "b", "c", "d"]);
    const updated = PersistentSegmentTree.update(original, 0, "X");

    // The roots must be different objects
    expect(updated.root).not.toBe(original.root);

    // But they should share some nodes (the right subtree is untouched)
    const origNodes = collectNodeSet(original.root);
    const updNodes = collectNodeSet(updated.root);

    let shared = 0;
    for (const n of updNodes) {
      if (origNodes.has(n)) shared++;
    }

    // At least one internal/leaf node must be shared (the right subtree)
    expect(shared).toBeGreaterThan(0);
  });

  it("creates only O(log n) new nodes", () => {
    const n = 16; // power of 2 for a perfectly balanced tree
    const lines = Array.from({ length: n }, (_, i) => `line-${i}`);
    const original = PersistentSegmentTree.build(lines);
    const updated = PersistentSegmentTree.update(original, 7, "CHANGED");

    const origNodes = collectNodeSet(original.root);
    const updNodes = collectNodeSet(updated.root);

    let newCount = 0;
    for (const node of updNodes) {
      if (!origNodes.has(node)) newCount++;
    }

    // For n=16 leaves, tree depth = log2(16) + 1 = 5 levels
    // Path-copy creates at most depth nodes (leaf + ancestors) = 5
    expect(newCount).toBeLessThanOrEqual(Math.ceil(Math.log2(n)) + 1);
  });

  it("supports chained updates producing independent versions", () => {
    const v0 = PersistentSegmentTree.build(["a", "b", "c"]);
    const v1 = PersistentSegmentTree.update(v0, 0, "A");
    const v2 = PersistentSegmentTree.update(v1, 1, "B");
    const v3 = PersistentSegmentTree.update(v2, 2, "C");

    expect(PersistentSegmentTree.getAll(v0)).toEqual(["a", "b", "c"]);
    expect(PersistentSegmentTree.getAll(v1)).toEqual(["A", "b", "c"]);
    expect(PersistentSegmentTree.getAll(v2)).toEqual(["A", "B", "c"]);
    expect(PersistentSegmentTree.getAll(v3)).toEqual(["A", "B", "C"]);
  });

  it("throws on out-of-bounds", () => {
    const root = PersistentSegmentTree.build(["a"]);
    expect(() => PersistentSegmentTree.update(root, 1, "x")).toThrow(RangeError);
    expect(() => PersistentSegmentTree.update(root, -1, "x")).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// insertLine
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.insertLine", () => {
  it("inserts at the beginning", () => {
    const root = PersistentSegmentTree.build(["b", "c"]);
    const result = PersistentSegmentTree.insertLine(root, 0, "a");
    expect(PersistentSegmentTree.getAll(result)).toEqual(["a", "b", "c"]);
    expect(result.lineCount).toBe(3);
  });

  it("inserts in the middle", () => {
    const root = PersistentSegmentTree.build(["a", "c"]);
    const result = PersistentSegmentTree.insertLine(root, 1, "b");
    expect(PersistentSegmentTree.getAll(result)).toEqual(["a", "b", "c"]);
  });

  it("appends at the end", () => {
    const root = PersistentSegmentTree.build(["a", "b"]);
    const result = PersistentSegmentTree.insertLine(root, 2, "c");
    expect(PersistentSegmentTree.getAll(result)).toEqual(["a", "b", "c"]);
  });

  it("inserts into an empty tree", () => {
    const root = PersistentSegmentTree.build([]);
    const result = PersistentSegmentTree.insertLine(root, 0, "first");
    expect(PersistentSegmentTree.getAll(result)).toEqual(["first"]);
    expect(result.lineCount).toBe(1);
  });

  it("does not mutate the original tree", () => {
    const original = PersistentSegmentTree.build(["a", "b"]);
    PersistentSegmentTree.insertLine(original, 1, "x");
    expect(PersistentSegmentTree.getAll(original)).toEqual(["a", "b"]);
    expect(original.lineCount).toBe(2);
  });

  it("throws on out-of-bounds index", () => {
    const root = PersistentSegmentTree.build(["a"]);
    expect(() => PersistentSegmentTree.insertLine(root, 2, "x")).toThrow(RangeError);
    expect(() => PersistentSegmentTree.insertLine(root, -1, "x")).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// deleteLine
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.deleteLine", () => {
  it("deletes from the beginning", () => {
    const root = PersistentSegmentTree.build(["a", "b", "c"]);
    const result = PersistentSegmentTree.deleteLine(root, 0);
    expect(PersistentSegmentTree.getAll(result)).toEqual(["b", "c"]);
  });

  it("deletes from the middle", () => {
    const root = PersistentSegmentTree.build(["a", "b", "c"]);
    const result = PersistentSegmentTree.deleteLine(root, 1);
    expect(PersistentSegmentTree.getAll(result)).toEqual(["a", "c"]);
  });

  it("deletes from the end", () => {
    const root = PersistentSegmentTree.build(["a", "b", "c"]);
    const result = PersistentSegmentTree.deleteLine(root, 2);
    expect(PersistentSegmentTree.getAll(result)).toEqual(["a", "b"]);
  });

  it("deletes the only line leaving an empty tree", () => {
    const root = PersistentSegmentTree.build(["solo"]);
    const result = PersistentSegmentTree.deleteLine(root, 0);
    expect(PersistentSegmentTree.getAll(result)).toEqual([]);
    expect(result.lineCount).toBe(0);
  });

  it("does not mutate the original tree", () => {
    const original = PersistentSegmentTree.build(["a", "b", "c"]);
    PersistentSegmentTree.deleteLine(original, 1);
    expect(PersistentSegmentTree.getAll(original)).toEqual(["a", "b", "c"]);
  });

  it("throws on out-of-bounds", () => {
    const root = PersistentSegmentTree.build(["a"]);
    expect(() => PersistentSegmentTree.deleteLine(root, 1)).toThrow(RangeError);
    expect(() => PersistentSegmentTree.deleteLine(root, -1)).toThrow(RangeError);
  });

  it("throws on empty tree", () => {
    const empty = PersistentSegmentTree.build([]);
    expect(() => PersistentSegmentTree.deleteLine(empty, 0)).toThrow(RangeError);
  });
});

// ---------------------------------------------------------------------------
// diff
// ---------------------------------------------------------------------------

describe("PersistentSegmentTree.diff", () => {
  it("returns empty array for identical trees", () => {
    const root = PersistentSegmentTree.build(["a", "b", "c"]);
    expect(PersistentSegmentTree.diff(root, root)).toEqual([]);
  });

  it("returns empty array for trees with same content (different build)", () => {
    const a = PersistentSegmentTree.build(["a", "b", "c"]);
    const b = PersistentSegmentTree.build(["a", "b", "c"]);
    expect(PersistentSegmentTree.diff(a, b)).toEqual([]);
  });

  it("detects a single modified line (same-size diff)", () => {
    const a = PersistentSegmentTree.build(["a", "b", "c", "d"]);
    const b = PersistentSegmentTree.update(a, 2, "C");

    const diff = PersistentSegmentTree.diff(a, b);
    expect(diff).toEqual([
      { lineNumber: 2, type: "modified", oldValue: "c", newValue: "C" },
    ]);
  });

  it("detects multiple modified lines", () => {
    const a = PersistentSegmentTree.build(["a", "b", "c", "d"]);
    const b = PersistentSegmentTree.update(
      PersistentSegmentTree.update(a, 0, "A"),
      3,
      "D",
    );

    const diff = PersistentSegmentTree.diff(a, b);
    expect(diff).toHaveLength(2);
    expect(diff).toContainEqual({
      lineNumber: 0,
      type: "modified",
      oldValue: "a",
      newValue: "A",
    });
    expect(diff).toContainEqual({
      lineNumber: 3,
      type: "modified",
      oldValue: "d",
      newValue: "D",
    });
  });

  it("detects an added line (different-size diff)", () => {
    const a = PersistentSegmentTree.build(["a", "b"]);
    const b = PersistentSegmentTree.insertLine(a, 1, "x");

    const diff = PersistentSegmentTree.diff(a, b);
    expect(diff.length).toBeGreaterThan(0);
    // Should contain an "added" entry
    const added = diff.filter((d) => d.type === "added");
    expect(added.length).toBeGreaterThanOrEqual(1);
  });

  it("detects a removed line (different-size diff)", () => {
    const a = PersistentSegmentTree.build(["a", "b", "c"]);
    const b = PersistentSegmentTree.deleteLine(a, 1);

    const diff = PersistentSegmentTree.diff(a, b);
    expect(diff.length).toBeGreaterThan(0);
    const removed = diff.filter((d) => d.type === "removed");
    expect(removed.length).toBeGreaterThanOrEqual(1);
  });

  it("skips identical subtrees (hash optimization)", () => {
    // Build a large tree, change only one line. The diff should find
    // exactly 1 entry — proving it didn't false-positive on shared subtrees.
    const lines = Array.from({ length: 64 }, (_, i) => `line-${i}`);
    const a = PersistentSegmentTree.build(lines);
    const b = PersistentSegmentTree.update(a, 42, "CHANGED");

    const diff = PersistentSegmentTree.diff(a, b);
    expect(diff).toEqual([
      { lineNumber: 42, type: "modified", oldValue: "line-42", newValue: "CHANGED" },
    ]);
  });

  it("handles two empty trees", () => {
    const a = PersistentSegmentTree.build([]);
    const b = PersistentSegmentTree.build([]);
    expect(PersistentSegmentTree.diff(a, b)).toEqual([]);
  });
});
