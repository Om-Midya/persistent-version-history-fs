import type { DiffState } from "../hooks/useFileManager";
import "./DiffViewer.css";

interface Props {
  diff: DiffState;
  onClose: () => void;
}

export function DiffViewer({ diff, onClose }: Props) {
  return (
    <div className="diff-viewer">
      <div className="diff-header">
        <span>
          Diff: v{diff.v1} &rarr; v{diff.v2}
          {diff.identical && " (identical)"}
        </span>
        <button className="btn btn-sm" onClick={onClose}>
          Close
        </button>
      </div>

      {diff.identical ? (
        <div className="diff-empty">No differences found.</div>
      ) : (
        <div className="diff-entries">
          {diff.entries.map((entry, i) => (
            <div key={i} className={`diff-entry diff-${entry.type}`}>
              <span className="diff-line-num">L{entry.lineNumber + 1}</span>
              <span className="diff-type-badge">{entry.type}</span>
              <div className="diff-content">
                {(entry.type === "removed" || entry.type === "modified") && (
                  <div className="diff-old">
                    <span className="diff-prefix">&minus;</span>
                    {entry.oldValue}
                  </div>
                )}
                {(entry.type === "added" || entry.type === "modified") && (
                  <div className="diff-new">
                    <span className="diff-prefix">+</span>
                    {entry.newValue}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
