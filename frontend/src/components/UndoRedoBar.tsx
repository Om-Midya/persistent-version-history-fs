import "./UndoRedoBar.css";

interface Props {
  canUndo: boolean;
  canRedo: boolean;
  flash: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

export function UndoRedoBar({ canUndo, canRedo, flash, onUndo, onRedo }: Props) {
  return (
    <div className={`undo-redo-bar ${flash ? "flash" : ""}`}>
      <button
        className="btn btn-sm"
        disabled={!canUndo}
        onClick={onUndo}
        title="Undo (Ctrl+Z)"
      >
        &#8630; Undo
      </button>
      <button
        className="btn btn-sm"
        disabled={!canRedo}
        onClick={onRedo}
        title="Redo (Ctrl+Shift+Z)"
      >
        Redo &#8631;
      </button>
    </div>
  );
}
