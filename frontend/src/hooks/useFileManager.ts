import { useState, useEffect, useRef, useCallback } from "react";
import * as api from "../api";
import type { VersionMeta, DiffEntry } from "../types";

export interface DiffState {
  v1: number;
  v2: number;
  entries: DiffEntry[];
  identical: boolean;
}

export interface FileManagerState {
  files: string[];
  selectedFileId: string | null;
  content: string;
  lines: string[];
  version: number;
  versions: VersionMeta[];
  undoDepth: number;
  redoDepth: number;
  flashUndo: boolean;
  previewVersion: number | null;
  previewContent: string | null;
  diffState: DiffState | null;
  loading: boolean;
}

export interface FileManagerActions {
  createFile: (id: string, content: string) => Promise<void>;
  selectFile: (id: string) => Promise<void>;
  updateLine: (lineIndex: number, newValue: string) => Promise<void>;
  insertLine: (lineIndex: number, value: string) => Promise<void>;
  deleteLine: (lineIndex: number) => Promise<void>;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  previewVer: (num: number | null) => Promise<void>;
  restore: (num: number) => Promise<void>;
  loadDiff: (v1: number, v2: number) => Promise<void>;
  clearDiff: () => void;
  clearPreview: () => void;
}

const EMPTY: FileManagerState = {
  files: [],
  selectedFileId: null,
  content: "",
  lines: [],
  version: 0,
  versions: [],
  undoDepth: 0,
  redoDepth: 0,
  flashUndo: false,
  previewVersion: null,
  previewContent: null,
  diffState: null,
  loading: false,
};

export function useFileManager(
  onToast: (msg: string, type: "success" | "error" | "info") => void,
): [FileManagerState, FileManagerActions] {
  const [state, setState] = useState<FileManagerState>(EMPTY);

  // Ref to always read the latest state inside async callbacks
  const stateRef = useRef(state);
  stateRef.current = state;

  // Stable ref for toast to avoid stale closures
  const toastRef = useRef(onToast);
  toastRef.current = onToast;

  /** Merge partial into state (always uses updater → no stale captures). */
  const patch = useCallback(
    (partial: Partial<FileManagerState>) =>
      setState((prev) => ({ ...prev, ...partial })),
    [],
  );

  /**
   * Merge partial that depends on current state.
   * The `fn` receives the *current* state at the time of the update.
   */
  const patchFn = useCallback(
    (fn: (prev: FileManagerState) => Partial<FileManagerState>) =>
      setState((prev) => ({ ...prev, ...fn(prev) })),
    [],
  );

  // -- Internal helpers (stable, no state in closure) ---------------------

  const loadFile = useCallback(
    async (id: string) => {
      const [fileRes, versRes] = await Promise.all([
        api.getFile(id),
        api.getVersions(id),
      ]);
      // Guard against stale request
      if (stateRef.current.selectedFileId !== id) return;
      const lines = fileRes.content === "" ? [] : fileRes.content.split("\n");
      patch({
        content: fileRes.content,
        lines,
        version: fileRes.version,
        versions: versRes.versions,
        previewVersion: null,
        previewContent: null,
        diffState: null,
      });
    },
    [patch],
  );

  /** After a successful edit/undo/redo, sync state from API result. */
  const syncAfterMutation = useCallback(
    async (
      result: { version: number; content: string },
      undoDelta: number,
      redoDelta: number,
    ) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      const versRes = await api.getVersions(id);
      const lines = result.content === "" ? [] : result.content.split("\n");
      patchFn((prev) => ({
        content: result.content,
        lines,
        version: result.version,
        versions: versRes.versions,
        undoDepth: Math.max(0, prev.undoDepth + undoDelta),
        redoDepth: Math.max(0, prev.redoDepth + redoDelta),
        previewVersion: null,
        previewContent: null,
        loading: false,
      }));
    },
    [patchFn],
  );

  // -- Actions (stable refs, read stateRef.current for latest values) -----

  const actions = useRef<FileManagerActions>({
    createFile: async (id, content) => {
      patch({ loading: true });
      try {
        await api.createFile(id, content);
        patchFn((prev) => ({
          files: [...prev.files, id],
          loading: false,
        }));
        toastRef.current(`Created "${id}"`, "success");
        // Select the new file
        await actions.current.selectFile(id);
      } catch (e: unknown) {
        patch({ loading: false });
        toastRef.current((e as Error).message, "error");
      }
    },

    selectFile: async (id) => {
      patch({
        selectedFileId: id,
        loading: true,
        undoDepth: 0,
        redoDepth: 0,
        diffState: null,
        previewVersion: null,
        previewContent: null,
      });
      try {
        await loadFile(id);
        patch({ loading: false });
      } catch (e: unknown) {
        patch({ loading: false });
        toastRef.current((e as Error).message, "error");
      }
    },

    updateLine: async (lineIndex, newValue) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      try {
        const result = await api.editFile(id, "update", lineIndex, newValue);
        const rd = stateRef.current.redoDepth;
        await syncAfterMutation(result, 1, -rd);
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    insertLine: async (lineIndex, value) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      try {
        const result = await api.editFile(id, "insert", lineIndex, value);
        const rd = stateRef.current.redoDepth;
        await syncAfterMutation(result, 1, -rd);
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    deleteLine: async (lineIndex) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      try {
        const result = await api.editFile(id, "delete", lineIndex);
        const rd = stateRef.current.redoDepth;
        await syncAfterMutation(result, 1, -rd);
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    undo: async () => {
      const { selectedFileId: id, undoDepth } = stateRef.current;
      if (!id || undoDepth <= 0) return;
      try {
        const result = await api.undo(id);
        await syncAfterMutation(result, -1, 1);
        toastRef.current("Undo", "info");
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    redo: async () => {
      const { selectedFileId: id, redoDepth } = stateRef.current;
      if (!id || redoDepth <= 0) return;
      try {
        const result = await api.redo(id);
        await syncAfterMutation(result, 1, -1);
        toastRef.current("Redo", "info");
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    previewVer: async (num) => {
      const id = stateRef.current.selectedFileId;
      if (!id || num === null) {
        patch({ previewVersion: null, previewContent: null });
        return;
      }
      try {
        const result = await api.getVersion(id, num);
        patch({ previewVersion: num, previewContent: result.content });
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    restore: async (num) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      patch({ loading: true });
      try {
        const result = await api.restoreVersion(id, num);
        const versRes = await api.getVersions(id);
        const lines =
          result.content === "" ? [] : result.content.split("\n");
        patch({
          content: result.content,
          lines,
          version: result.version,
          versions: versRes.versions,
          undoDepth: num + 1,
          redoDepth: 0,
          previewVersion: null,
          previewContent: null,
          diffState: null,
          loading: false,
          flashUndo: true,
        });
        toastRef.current(
          `Restored to v${num} \u2014 undo stack rebuilt with ${num + 1} versions`,
          "success",
        );
        setTimeout(() => patch({ flashUndo: false }), 800);
      } catch (e: unknown) {
        patch({ loading: false });
        toastRef.current((e as Error).message, "error");
      }
    },

    loadDiff: async (v1, v2) => {
      const id = stateRef.current.selectedFileId;
      if (!id) return;
      try {
        const result = await api.diff(id, v1, v2);
        patch({
          diffState: {
            v1,
            v2,
            entries: result.changes,
            identical: result.identical,
          },
        });
      } catch (e: unknown) {
        toastRef.current((e as Error).message, "error");
      }
    },

    clearDiff: () => patch({ diffState: null }),

    clearPreview: () =>
      patch({ previewVersion: null, previewContent: null }),
  });

  // Keep action refs current when deps change
  // (loadFile and syncAfterMutation are stable due to useCallback with [])
  // so actions.current stays valid across renders

  // -- Keyboard shortcuts -------------------------------------------------

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Block keyboard shortcuts while previewing a version
      if (stateRef.current.previewVersion !== null) return;

      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        actions.current.undo();
      }
      if (isMod && ((e.key === "z" && e.shiftKey) || e.key === "y")) {
        e.preventDefault();
        actions.current.redo();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return [state, actions.current];
}
