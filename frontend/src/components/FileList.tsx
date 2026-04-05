import { useState } from "react";
import "./FileList.css";

interface Props {
  files: string[];
  selectedFileId: string | null;
  onSelect: (id: string) => void;
  onCreate: (id: string, content: string) => void;
  loading: boolean;
}

export function FileList({
  files,
  selectedFileId,
  onSelect,
  onCreate,
  loading,
}: Props) {
  const [showForm, setShowForm] = useState(false);
  const [newId, setNewId] = useState("");
  const [newContent, setNewContent] = useState("");

  const handleCreate = () => {
    const id = newId.trim();
    if (!id) return;
    onCreate(id, newContent);
    setNewId("");
    setNewContent("");
    setShowForm(false);
  };

  return (
    <div className="file-list">
      <div className="file-list-header">
        <h2>Files</h2>
        <button
          className="btn btn-sm"
          onClick={() => setShowForm(!showForm)}
        >
          {showForm ? "Cancel" : "+ New"}
        </button>
      </div>

      {showForm && (
        <div className="file-create-form">
          <input
            className="input"
            placeholder="filename.txt"
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            autoFocus
          />
          <textarea
            className="input"
            placeholder="Initial content (optional)"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            rows={3}
          />
          <button
            className="btn btn-primary btn-sm"
            onClick={handleCreate}
            disabled={!newId.trim() || loading}
          >
            Create
          </button>
        </div>
      )}

      <ul className="file-items">
        {files.map((id) => (
          <li
            key={id}
            className={`file-item ${id === selectedFileId ? "active" : ""}`}
            onClick={() => onSelect(id)}
          >
            <span className="file-icon">&#9782;</span>
            {id}
          </li>
        ))}
        {files.length === 0 && (
          <li className="file-item empty">No files yet</li>
        )}
      </ul>
    </div>
  );
}
