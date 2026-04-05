/**
 * Core type definitions for the persistent versioned filesystem.
 *
 * All tree-related interfaces use `readonly` fields to enforce immutability
 * at the type level — the persistent segment tree must never mutate nodes.
 */

// ---------------------------------------------------------------------------
// Segment Tree Types
// ---------------------------------------------------------------------------

/**
 * A single node in the persistent segment tree.
 *
 * - Leaf nodes: `left` and `right` are `null`, `value` holds one line of text.
 * - Internal nodes: `left` and/or `right` point to children, `value` is `null`.
 *
 * `hash` is a content hash of the entire subtree — two nodes with the same
 * hash are guaranteed (with high probability) to represent identical content.
 * This enables O(k log n) diff where k = number of changed subtrees.
 *
 * `size` is the number of leaves in the subtree (= number of lines).
 */
export interface TreeNode {
  readonly left: TreeNode | null;
  readonly right: TreeNode | null;
  readonly value: string | null;
  readonly hash: string;
  readonly size: number;
}

/**
 * A snapshot of the entire file at a point in time.
 * Wraps the tree root and caches the total line count.
 */
export interface RootNode {
  readonly root: TreeNode | null;
  readonly lineCount: number;
}

// ---------------------------------------------------------------------------
// Edit Operations
// ---------------------------------------------------------------------------

/** Update an existing line's content. */
export interface UpdateOp {
  readonly type: "update";
  readonly lineIndex: number;
  readonly newValue: string;
}

/** Insert a new line at the given index (existing lines shift right). */
export interface InsertOp {
  readonly type: "insert";
  readonly lineIndex: number;
  readonly value: string;
}

/** Delete the line at the given index (subsequent lines shift left). */
export interface DeleteOp {
  readonly type: "delete";
  readonly lineIndex: number;
}

/** Discriminated union of all edit operations. */
export type EditOp = UpdateOp | InsertOp | DeleteOp;

// ---------------------------------------------------------------------------
// Diff Types
// ---------------------------------------------------------------------------

/** A single changed line between two versions. */
export interface DiffEntry {
  readonly lineNumber: number;
  readonly type: "added" | "removed" | "modified";
  readonly oldValue?: string;
  readonly newValue?: string;
}

/** Result of comparing two tree snapshots. */
export type DiffResult = DiffEntry[];

// ---------------------------------------------------------------------------
// Version Metadata
// ---------------------------------------------------------------------------

/** Metadata stored alongside each version snapshot. */
export interface VersionMeta {
  readonly version: number;
  readonly timestamp: number;
  readonly editOp: EditOp | null;
  readonly summary: string;
}
