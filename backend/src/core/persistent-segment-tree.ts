/**
 * Persistent Segment Tree — fat-node, path-copying implementation.
 *
 * Stores file content as an array of lines where each leaf holds one line.
 * Every mutation produces a **new** root; old roots remain intact, giving
 * O(1) access to any historical version.
 *
 * Complexity summary (n = number of lines):
 *   build        O(n)
 *   update       O(log n)      — path-copying
 *   insertLine   O(n)          — rebuild (array size changes)
 *   deleteLine   O(n)          — rebuild (array size changes)
 *   query        O(log n)
 *   queryRange   O(k + log n)  — k = range width
 *   getAll       O(n)
 *   diff         O(k log n)    — k = number of differing subtrees (best case)
 *                O(n)          — worst case (different tree sizes)
 *
 * @module
 */

import type { TreeNode, RootNode, DiffEntry, DiffResult } from "./types.js";

// ---------------------------------------------------------------------------
// Hashing helpers
// ---------------------------------------------------------------------------

/**
 * FNV-1a 32-bit string hash — fast, non-cryptographic.
 * Returns a fixed-width hex string for deterministic comparison.
 *
 * @internal
 */
function hashString(s: string): string {
  let h = 0x811c9dc5; // FNV offset basis
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193); // FNV prime
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Combine two child hashes into a parent hash.
 * Uses a delimiter to avoid ambiguity (e.g. hash("ab","") !== hash("a","b")).
 *
 * @internal
 */
function combineHashes(left: string, right: string): string {
  return hashString(left + ":" + right);
}

// ---------------------------------------------------------------------------
// Node constructors — never mutate, always allocate
// ---------------------------------------------------------------------------

/**
 * Create a leaf node holding a single line of text.
 *
 * @internal
 */
function makeLeaf(value: string): TreeNode {
  return Object.freeze({
    left: null,
    right: null,
    value,
    hash: hashString(value),
    size: 1,
  });
}

/**
 * Create an internal node from two children.
 * Either child may be `null` (but not both in a well-formed tree).
 *
 * @internal
 */
function makeInternal(
  left: TreeNode | null,
  right: TreeNode | null,
): TreeNode {
  const leftHash = left?.hash ?? "";
  const rightHash = right?.hash ?? "";
  const leftSize = left?.size ?? 0;
  const rightSize = right?.size ?? 0;

  return Object.freeze({
    left,
    right,
    value: null,
    hash: combineHashes(leftHash, rightHash),
    size: leftSize + rightSize,
  });
}

// ---------------------------------------------------------------------------
// Recursive tree construction
// ---------------------------------------------------------------------------

/**
 * Build a balanced segment tree over `lines[lo..hi)`.
 *
 * @internal
 */
function buildNode(lines: string[], lo: number, hi: number): TreeNode | null {
  if (lo >= hi) return null;
  if (hi - lo === 1) return makeLeaf(lines[lo]);

  const mid = (lo + hi) >>> 1;
  return makeInternal(buildNode(lines, lo, mid), buildNode(lines, mid, hi));
}

// ---------------------------------------------------------------------------
// Path-copy update
// ---------------------------------------------------------------------------

/**
 * Return a new subtree identical to `node` except the leaf at `idx` (within
 * the `[lo, hi)` range this node covers) now has value `newValue`.
 *
 * Only the O(log n) nodes along the root-to-leaf path are newly allocated;
 * every other node is shared with the original tree.
 *
 * @internal
 */
function updateNode(
  node: TreeNode,
  lo: number,
  hi: number,
  idx: number,
  newValue: string,
): TreeNode {
  // Leaf — replace value
  if (hi - lo === 1) {
    return makeLeaf(newValue);
  }

  const mid = (lo + hi) >>> 1;

  if (idx < mid) {
    // Target is in the left subtree — recurse left, reuse right
    return makeInternal(
      updateNode(node.left!, lo, mid, idx, newValue),
      node.right,
    );
  } else {
    // Target is in the right subtree — recurse right, reuse left
    return makeInternal(
      node.left,
      updateNode(node.right!, mid, hi, idx, newValue),
    );
  }
}

// ---------------------------------------------------------------------------
// Leaf collection
// ---------------------------------------------------------------------------

/**
 * In-order traversal collecting all leaf values.
 *
 * @internal
 */
function collectLeaves(node: TreeNode | null, out: string[]): void {
  if (node === null) return;

  if (node.value !== null) {
    // Leaf
    out.push(node.value);
    return;
  }

  collectLeaves(node.left, out);
  collectLeaves(node.right, out);
}

// ---------------------------------------------------------------------------
// Range query helper
// ---------------------------------------------------------------------------

/**
 * Collect leaf values in `[qlo, qhi)` from the subtree covering `[lo, hi)`.
 *
 * @internal
 */
function queryRangeNode(
  node: TreeNode | null,
  lo: number,
  hi: number,
  qlo: number,
  qhi: number,
  out: string[],
): void {
  if (node === null || lo >= qhi || hi <= qlo) return;

  // Fully inside the query range
  if (qlo <= lo && hi <= qhi) {
    collectLeaves(node, out);
    return;
  }

  const mid = (lo + hi) >>> 1;
  queryRangeNode(node.left, lo, mid, qlo, qhi, out);
  queryRangeNode(node.right, mid, hi, qlo, qhi, out);
}

// ---------------------------------------------------------------------------
// Diff helpers
// ---------------------------------------------------------------------------

/**
 * Parallel walk of two same-sized subtrees.
 * Skips entire subtrees when hashes match (the key optimisation).
 *
 * @internal
 */
function diffSameSize(
  a: TreeNode | null,
  b: TreeNode | null,
  offset: number,
  out: DiffEntry[],
): void {
  if (a === null && b === null) return;

  // Hash match → identical content, skip
  if (a !== null && b !== null && a.hash === b.hash) return;

  // Both are leaves — content differs
  if (a !== null && a.value !== null && b !== null && b.value !== null) {
    out.push({
      lineNumber: offset,
      type: "modified",
      oldValue: a.value,
      newValue: b.value,
    });
    return;
  }

  // Recurse into children
  const aLeft = a?.left ?? null;
  const aRight = a?.right ?? null;
  const bLeft = b?.left ?? null;
  const bRight = b?.right ?? null;
  const leftSize = aLeft?.size ?? bLeft?.size ?? 0;

  diffSameSize(aLeft, bLeft, offset, out);
  diffSameSize(aRight, bRight, offset + leftSize, out);
}

/**
 * Diff two flat line arrays when the trees have different sizes.
 * Falls back to a simple positional comparison that detects added, removed,
 * and modified lines.
 *
 * Uses a straightforward O(n + m) approach: walk from both ends inward
 * to find the common prefix and suffix, then report the middle section.
 *
 * @internal
 */
function diffFlatArrays(linesA: string[], linesB: string[]): DiffEntry[] {
  const out: DiffEntry[] = [];
  const lenA = linesA.length;
  const lenB = linesB.length;

  // Common prefix
  let prefixLen = 0;
  while (
    prefixLen < lenA &&
    prefixLen < lenB &&
    linesA[prefixLen] === linesB[prefixLen]
  ) {
    prefixLen++;
  }

  // Common suffix (not overlapping with prefix)
  let suffixLen = 0;
  while (
    suffixLen < lenA - prefixLen &&
    suffixLen < lenB - prefixLen &&
    linesA[lenA - 1 - suffixLen] === linesB[lenB - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  const midA = lenA - prefixLen - suffixLen;
  const midB = lenB - prefixLen - suffixLen;

  // Differing middle section
  const maxMid = Math.max(midA, midB);
  for (let i = 0; i < maxMid; i++) {
    const idxA = prefixLen + i;
    const idxB = prefixLen + i;

    if (i < midA && i < midB) {
      // Both sides have a line at this offset
      if (linesA[idxA] !== linesB[idxB]) {
        out.push({
          lineNumber: idxB,
          type: "modified",
          oldValue: linesA[idxA],
          newValue: linesB[idxB],
        });
      }
    } else if (i >= midA) {
      // Extra line in B → added
      out.push({
        lineNumber: idxB,
        type: "added",
        newValue: linesB[idxB],
      });
    } else {
      // Extra line in A → removed
      out.push({
        lineNumber: idxA,
        type: "removed",
        oldValue: linesA[idxA],
      });
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export class PersistentSegmentTree {
  // Utility: this class is stateless — all methods are static.
  private constructor() {} // prevent instantiation

  /**
   * Build a segment tree from an array of lines.
   *
   * **Time:** O(n)
   * **Space:** O(n) new nodes
   *
   * @param lines — each element is one line of text
   * @returns a `RootNode` snapshot
   */
  static build(lines: string[]): RootNode {
    const root = buildNode(lines, 0, lines.length);
    return Object.freeze({ root, lineCount: lines.length });
  }

  /**
   * Update a single line's content via path-copying.
   *
   * **Time:** O(log n)
   * **Space:** O(log n) new nodes (rest shared with old tree)
   *
   * @returns a **new** `RootNode`; the original is unmodified
   * @throws RangeError if `lineIndex` is out of bounds
   */
  static update(root: RootNode, lineIndex: number, newValue: string): RootNode {
    if (root.root === null || lineIndex < 0 || lineIndex >= root.lineCount) {
      throw new RangeError(
        `lineIndex ${lineIndex} out of bounds [0, ${root.lineCount})`,
      );
    }

    const newRoot = updateNode(root.root, 0, root.lineCount, lineIndex, newValue);
    return Object.freeze({ root: newRoot, lineCount: root.lineCount });
  }

  /**
   * Insert a new line at `lineIndex`. Existing lines at ≥ lineIndex shift right.
   *
   * **Time:** O(n) — extracts all leaves, splices, and rebuilds
   * **Space:** O(n) entirely new tree
   *
   * @param lineIndex — 0 ≤ lineIndex ≤ lineCount (lineCount = append)
   * @returns a **new** `RootNode`
   * @throws RangeError if `lineIndex` is out of bounds
   */
  static insertLine(
    root: RootNode,
    lineIndex: number,
    line: string,
  ): RootNode {
    if (lineIndex < 0 || lineIndex > root.lineCount) {
      throw new RangeError(
        `lineIndex ${lineIndex} out of bounds [0, ${root.lineCount}]`,
      );
    }

    const lines = PersistentSegmentTree.getAll(root);
    lines.splice(lineIndex, 0, line);
    return PersistentSegmentTree.build(lines);
  }

  /**
   * Delete the line at `lineIndex`. Subsequent lines shift left.
   *
   * **Time:** O(n) — extracts all leaves, splices, and rebuilds
   * **Space:** O(n) entirely new tree
   *
   * @returns a **new** `RootNode`
   * @throws RangeError if `lineIndex` is out of bounds or file is empty
   */
  static deleteLine(root: RootNode, lineIndex: number): RootNode {
    if (root.root === null || lineIndex < 0 || lineIndex >= root.lineCount) {
      throw new RangeError(
        `lineIndex ${lineIndex} out of bounds [0, ${root.lineCount})`,
      );
    }

    const lines = PersistentSegmentTree.getAll(root);
    lines.splice(lineIndex, 1);
    return PersistentSegmentTree.build(lines);
  }

  /**
   * Query a single line by index.
   *
   * **Time:** O(log n)
   *
   * @throws RangeError if index is out of bounds
   */
  static query(root: RootNode, lineIndex: number): string {
    if (root.root === null || lineIndex < 0 || lineIndex >= root.lineCount) {
      throw new RangeError(
        `lineIndex ${lineIndex} out of bounds [0, ${root.lineCount})`,
      );
    }

    let node = root.root;
    let lo = 0;
    let hi = root.lineCount;

    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (lineIndex < mid) {
        node = node.left!;
        hi = mid;
      } else {
        node = node.right!;
        lo = mid;
      }
    }

    return node.value!;
  }

  /**
   * Query a range of lines `[start, end)`.
   *
   * **Time:** O(k + log n) where k = end − start
   *
   * @throws RangeError if the range is invalid
   */
  static queryRange(root: RootNode, start: number, end: number): string[] {
    if (start < 0 || end > root.lineCount || start > end) {
      throw new RangeError(
        `range [${start}, ${end}) out of bounds [0, ${root.lineCount})`,
      );
    }
    if (start === end) return [];

    const out: string[] = [];
    queryRangeNode(root.root, 0, root.lineCount, start, end, out);
    return out;
  }

  /**
   * Reconstruct the full file content from the tree.
   *
   * **Time:** O(n)
   */
  static getAll(root: RootNode): string[] {
    const out: string[] = [];
    collectLeaves(root.root, out);
    return out;
  }

  /**
   * Diff two version snapshots.
   *
   * When both trees have the same size, performs a parallel walk that skips
   * subtrees with matching hashes — the key optimisation for persistent
   * data structures. Runs in O(k log n) where k = number of changed lines.
   *
   * When sizes differ (insert/delete occurred), falls back to a flat-array
   * comparison with common-prefix/suffix trimming — O(n).
   *
   * @returns array of `DiffEntry` (empty if versions are identical)
   */
  static diff(a: RootNode, b: RootNode): DiffResult {
    // Identical roots (same object or same hash on same size) → no diff
    if (a.root === b.root) return [];
    if (
      a.root !== null &&
      b.root !== null &&
      a.root.hash === b.root.hash &&
      a.lineCount === b.lineCount
    ) {
      return [];
    }

    // Same size → parallel walk with hash skipping
    if (a.lineCount === b.lineCount) {
      const entries: DiffEntry[] = [];
      diffSameSize(a.root, b.root, 0, entries);
      return entries;
    }

    // Different sizes → flat array fallback
    const linesA = PersistentSegmentTree.getAll(a);
    const linesB = PersistentSegmentTree.getAll(b);
    return diffFlatArrays(linesA, linesB);
  }
}
