import { useState, useRef, useEffect, useCallback } from "react";
import "./Editor.css";

interface Props {
  lines: string[];
  readOnly?: boolean;
  version: number;
  previewVersion: number | null;
  onUpdateLine: (lineIndex: number, newValue: string) => Promise<void>;
  onInsertLine: (lineIndex: number, value: string) => Promise<void>;
  onDeleteLine: (lineIndex: number) => Promise<void>;
}

/**
 * Line-numbered editor. Each line is an <input>.
 * - Edit + blur/Enter = update (debounced 300ms on blur)
 * - Enter = commit current line, then insert new line below
 * - Backspace on empty line = delete
 * - Arrow keys navigate between lines
 */
export function Editor({
  lines,
  readOnly = false,
  version,
  previewVersion,
  onUpdateLine,
  onInsertLine,
  onDeleteLine,
}: Props) {
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [editValues, setEditValues] = useState<Map<number, string>>(new Map());
  const inputRefs = useRef<Map<number, HTMLInputElement>>(new Map());
  const pendingFocus = useRef<number | null>(null);
  const debounceTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  // Reset edit state when content changes externally (undo/redo/restore)
  useEffect(() => {
    setEditValues(new Map());
    // Clear any pending debounce timers
    for (const timer of debounceTimers.current.values()) clearTimeout(timer);
    debounceTimers.current.clear();
  }, [version, previewVersion]);

  // Focus management after insert/delete
  useEffect(() => {
    if (pendingFocus.current !== null) {
      const input = inputRefs.current.get(pendingFocus.current);
      if (input) input.focus();
      pendingFocus.current = null;
    }
  });

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      for (const timer of debounceTimers.current.values()) clearTimeout(timer);
    };
  }, []);

  const getDisplayValue = useCallback(
    (idx: number): string => editValues.get(idx) ?? lines[idx] ?? "",
    [editValues, lines],
  );

  const handleChange = (idx: number, value: string) => {
    setEditValues((prev) => new Map(prev).set(idx, value));
  };

  /** Immediately commit a line if it has changed. */
  const commitLine = useCallback(
    async (idx: number) => {
      // Cancel any pending debounce for this line
      const timer = debounceTimers.current.get(idx);
      if (timer) {
        clearTimeout(timer);
        debounceTimers.current.delete(idx);
      }

      const edited = editValues.get(idx);
      if (edited !== undefined && edited !== lines[idx]) {
        await onUpdateLine(idx, edited);
      }
      setEditValues((prev) => {
        const next = new Map(prev);
        next.delete(idx);
        return next;
      });
    },
    [editValues, lines, onUpdateLine],
  );

  /** Schedule a debounced commit (300ms). */
  const debouncedCommit = useCallback(
    (idx: number) => {
      const existing = debounceTimers.current.get(idx);
      if (existing) clearTimeout(existing);

      debounceTimers.current.set(
        idx,
        setTimeout(() => {
          debounceTimers.current.delete(idx);
          commitLine(idx);
        }, 300),
      );
    },
    [commitLine],
  );

  const handleKeyDown = useCallback(
    async (e: React.KeyboardEvent<HTMLInputElement>, idx: number) => {
      if (readOnly) return;

      if (e.key === "Enter") {
        e.preventDefault();
        await commitLine(idx);
        await onInsertLine(idx + 1, "");
        pendingFocus.current = idx + 1;
      }

      if (e.key === "Backspace" && getDisplayValue(idx) === "") {
        // Delete empty line (but keep at least one line — empty file stays as one blank)
        if (lines.length > 1) {
          e.preventDefault();
          await onDeleteLine(idx);
          pendingFocus.current = Math.max(0, idx - 1);
        } else if (lines.length === 1) {
          // Only line and it's already empty — nothing to do
          e.preventDefault();
        }
      }

      // Arrow navigation — use displayLines length for correct bounds
      const lineCount = Math.max(lines.length, 1);
      if (e.key === "ArrowDown" && idx < lineCount - 1) {
        e.preventDefault();
        inputRefs.current.get(idx + 1)?.focus();
        setActiveLine(idx + 1);
      }

      if (e.key === "ArrowUp" && idx > 0) {
        e.preventDefault();
        inputRefs.current.get(idx - 1)?.focus();
        setActiveLine(idx - 1);
      }
    },
    [readOnly, commitLine, onInsertLine, onDeleteLine, lines.length, getDisplayValue],
  );

  // Show at least one blank line for empty files
  const displayLines = lines.length === 0 ? [""] : lines;
  const isPreview = previewVersion !== null;

  return (
    <div className="editor">
      <div className="editor-header">
        <span className="editor-version">
          {isPreview
            ? `Previewing v${previewVersion} (read-only)`
            : `v${version}`}
        </span>
        {isPreview && <span className="editor-badge preview">PREVIEW</span>}
      </div>
      <div className="editor-lines">
        {displayLines.map((line, idx) => (
          <div
            key={`${isPreview ? "p" : "e"}-${idx}`}
            className={`editor-line ${activeLine === idx && !isPreview ? "active" : ""}`}
          >
            <span className="line-num">{idx + 1}</span>
            <input
              ref={(el) => {
                if (el) inputRefs.current.set(idx, el);
                else inputRefs.current.delete(idx);
              }}
              className="line-input"
              value={isPreview ? line : getDisplayValue(idx)}
              readOnly={readOnly || isPreview}
              onChange={(e) => {
                handleChange(idx, e.target.value);
                debouncedCommit(idx);
              }}
              onFocus={() => setActiveLine(idx)}
              onBlur={() => {
                if (!isPreview) commitLine(idx);
              }}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              spellCheck={false}
            />
          </div>
        ))}
      </div>
      {!isPreview && !readOnly && (
        <button
          className="btn btn-sm editor-add-line"
          onClick={async () => {
            await onInsertLine(lines.length, "");
            pendingFocus.current = lines.length;
          }}
        >
          + Add line
        </button>
      )}
    </div>
  );
}
