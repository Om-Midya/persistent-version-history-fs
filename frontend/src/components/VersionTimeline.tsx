import { useState } from "react";
import type { VersionMeta } from "../types";
import type { DiffState } from "../hooks/useFileManager";
import "./VersionTimeline.css";

interface Props {
  versions: VersionMeta[];
  currentVersion: number;
  previewVersion: number | null;
  diffState: DiffState | null;
  onPreview: (num: number | null) => void;
  onRestore: (num: number) => void;
  onDiff: (v1: number, v2: number) => void;
  onClearDiff: () => void;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function VersionTimeline({
  versions,
  currentVersion,
  previewVersion,
  diffState,
  onPreview,
  onRestore,
  onDiff,
  onClearDiff,
}: Props) {
  const [diffV1, setDiffV1] = useState("");
  const [diffV2, setDiffV2] = useState("");

  const handleDiff = () => {
    const v1 = parseInt(diffV1, 10);
    const v2 = parseInt(diffV2, 10);
    if (!isNaN(v1) && !isNaN(v2) && v1 >= 0 && v2 >= 0) {
      onDiff(v1, v2);
    }
  };

  const reversed = [...versions].reverse();

  return (
    <div className="version-timeline">
      <div className="timeline-header">
        <h2>Versions</h2>
      </div>

      <div className="timeline-list">
        {reversed.map((v) => {
          const isCurrent = v.version === currentVersion;
          const isPreviewing = v.version === previewVersion;

          return (
            <div
              key={v.version}
              className={`timeline-item ${isCurrent ? "current" : ""} ${isPreviewing ? "previewing" : ""}`}
              onClick={() =>
                isPreviewing
                  ? onPreview(null)
                  : onPreview(v.version)
              }
            >
              <div className="timeline-dot" />
              <div className="timeline-content">
                <div className="timeline-version-row">
                  <span className="timeline-version">v{v.version}</span>
                  {isCurrent && (
                    <span className="timeline-tag">current</span>
                  )}
                  {isPreviewing && (
                    <span className="timeline-tag preview">viewing</span>
                  )}
                </div>
                <div className="timeline-summary">{v.summary}</div>
                <div className="timeline-time">{formatTime(v.timestamp)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Restore button when previewing */}
      {previewVersion !== null && previewVersion !== currentVersion && (
        <div className="timeline-actions">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => onRestore(previewVersion)}
          >
            Restore v{previewVersion}
          </button>
          <button
            className="btn btn-sm"
            onClick={() =>
              onDiff(previewVersion, currentVersion)
            }
          >
            Diff vs current
          </button>
          <button className="btn btn-sm" onClick={() => onPreview(null)}>
            Back to editing
          </button>
        </div>
      )}

      {/* Diff controls */}
      <div className="timeline-diff-controls">
        <h3>Compare versions</h3>
        <div className="diff-inputs">
          <input
            className="input input-sm"
            type="number"
            min={0}
            placeholder="v1"
            value={diffV1}
            onChange={(e) => setDiffV1(e.target.value)}
          />
          <span className="diff-vs">vs</span>
          <input
            className="input input-sm"
            type="number"
            min={0}
            placeholder="v2"
            value={diffV2}
            onChange={(e) => setDiffV2(e.target.value)}
          />
          <button className="btn btn-sm" onClick={handleDiff}>
            Diff
          </button>
        </div>
        {diffState && (
          <button className="btn btn-sm" onClick={onClearDiff}>
            Clear diff
          </button>
        )}
      </div>
    </div>
  );
}
