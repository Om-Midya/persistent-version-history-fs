import { useFileManager } from "./hooks/useFileManager";
import { useToast } from "./hooks/useToast";
import { FileList } from "./components/FileList";
import { Editor } from "./components/Editor";
import { UndoRedoBar } from "./components/UndoRedoBar";
import { VersionTimeline } from "./components/VersionTimeline";
import { DiffViewer } from "./components/DiffViewer";
import { ToastContainer } from "./components/Toast";
import "./App.css";

export default function App() {
  const { toasts, addToast, removeToast } = useToast();
  const [state, actions] = useFileManager(addToast);

  const hasFile = state.selectedFileId !== null;
  const displayLines =
    state.previewVersion !== null && state.previewContent !== null
      ? state.previewContent === ""
        ? []
        : state.previewContent.split("\n")
      : state.lines;

  return (
    <div className="app">
      {/* Left panel — file list */}
      <aside className="panel panel-left">
        <FileList
          files={state.files}
          selectedFileId={state.selectedFileId}
          onSelect={actions.selectFile}
          onCreate={actions.createFile}
          loading={state.loading}
        />
      </aside>

      {/* Center panel — editor + diff */}
      <main className="panel panel-center">
        {hasFile ? (
          <>
            <Editor
              lines={displayLines}
              readOnly={state.previewVersion !== null}
              version={state.version}
              previewVersion={state.previewVersion}
              onUpdateLine={actions.updateLine}
              onInsertLine={actions.insertLine}
              onDeleteLine={actions.deleteLine}
            />
            <UndoRedoBar
              canUndo={state.undoDepth > 0 && state.previewVersion === null}
              canRedo={state.redoDepth > 0 && state.previewVersion === null}
              flash={state.flashUndo}
              onUndo={actions.undo}
              onRedo={actions.redo}
            />
            {state.diffState && (
              <DiffViewer
                diff={state.diffState}
                onClose={actions.clearDiff}
              />
            )}
          </>
        ) : (
          <div className="empty-state">
            <p>Select or create a file to begin editing.</p>
          </div>
        )}
      </main>

      {/* Right panel — version timeline */}
      <aside className="panel panel-right">
        {hasFile ? (
          <VersionTimeline
            versions={state.versions}
            currentVersion={state.version}
            previewVersion={state.previewVersion}
            diffState={state.diffState}
            onPreview={actions.previewVer}
            onRestore={actions.restore}
            onDiff={actions.loadDiff}
            onClearDiff={actions.clearDiff}
          />
        ) : (
          <div className="empty-state">
            <p>No file selected</p>
          </div>
        )}
      </aside>

      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </div>
  );
}
