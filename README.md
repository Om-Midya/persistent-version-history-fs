# persistent-versioned-fs

A versioned, in-memory filesystem powered by a **persistent segment tree**. Every edit creates a new version while preserving all previous versions in memory through structural sharing. It supports undo/redo, version restore with undo-stack reconstruction, and O(k log n) hash-optimised diffing.

---

## What is a persistent segment tree?

A **segment tree** is a balanced binary tree built over an array — each leaf holds one element and each internal node aggregates its children. A **persistent** segment tree makes it immutable: instead of modifying nodes in place, every mutation creates new nodes along the changed path and reuses all unchanged subtrees. This is called **path copying**.

```
  Old root ─┐            New root ─┐
            ▼                      ▼
         [A]  (old)             [A'] (new — different hash)
        /    \                 /    \
     [B]    [C]  (old)      [B]    [C'] (new)
    reused  /  \           reused  /  \
         [D]  [E] (old)        [D]  [E'] (new leaf — changed line)
        reused                reused
```

**Why use it here?** Each version of a file is just a pointer to a root node. Since old roots remain valid, we get O(1) version snapshots with O(log n) cost per edit. Diffing two versions leverages bottom-up content hashes — if two nodes share the same hash, their entire subtrees are identical and the diff skips them in O(1).

---

## Time complexity

| Operation        | Time       | Space      | Notes                              |
|------------------|------------|------------|------------------------------------|
| `build`          | O(n)       | O(n)       | Balanced tree from array           |
| `update`         | O(log n)   | O(log n)   | Path-copying, rest shared          |
| `insertLine`     | O(n)       | O(n)       | Rebuild (array size changes)       |
| `deleteLine`     | O(n)       | O(n)       | Rebuild (array size changes)       |
| `query`          | O(log n)   | O(1)       | Binary search to leaf              |
| `queryRange`     | O(k+log n) | O(k)       | k = range width                    |
| `getAll`         | O(n)       | O(n)       | In-order traversal                 |
| `diff` (same n)  | O(k log n) | O(k)       | k = changed lines, hash skip       |
| `diff` (Δn)      | O(n)       | O(n)       | Flat-array fallback with trim      |
| `undo` / `redo`  | O(n)       | O(1)\*     | Reuses old root, appends version   |
| `restoreVersion` | O(n)       | O(v)       | v = target version (stack rebuild) |

\* Undo/redo reuse the historical root node — no tree copying needed. The O(n) comes only from reconstructing the string content for the response.

---

## How undo stack restoration works

When a user **restores** version N:

1. A new version entry is appended whose root is the same object as version N's root (no copying — structural sharing).
2. The **undo stack** is rebuilt to `[0, 1, 2, …, N]`, so the user can undo back through the entire history up to that point.
3. The **redo stack** is cleared.

After restoring version 3 of a file with 10 versions, the user can press Undo three times to walk back through v3 → v2 → v1 → v0. This is the “restore limited undo stack” feature — restoring does not give you the full history, only the history up to the restored point.

---

## Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                        Frontend (React + Vite)                   │
│                                                                  │
│  ┌─────────────┐  ┌──────────────────────┐  ┌─────────────────┐ │
│  │  FileList    │  │     Editor           │  │ VersionTimeline │ │
│  │  + Create    │  │  [line-numbered]     │  │  v5 ← current   │ │
│  │             │  │  [per-line inputs]   │  │  v4              │ │
│  │  file1.txt  │  │                      │  │  v3              │ │
│  │  file2.txt  │  │  ┌────────────────┐  │  │  v2              │ │
│  │             │  │  │  UndoRedoBar   │  │  │  v1              │ │
│  │             │  │  └────────────────┘  │  │                 │ │
│  │             │  │  ┌────────────────┐  │  │  [Restore]      │ │
│  │             │  │  │  DiffViewer    │  │  │  [Compare]      │ │
│  │             │  │  └────────────────┘  │  │                 │ │
│  └─────────────┘  └──────────────────────┘  └─────────────────┘ │
│                                                                  │
│  useFileManager hook ─── all state + API calls                   │
│  useToast hook ───────── notification queue                      │
└──────────────────────┬───────────────────────────────────────────┘
                       │ fetch (proxied /api → :3001)
┌──────────────────────▼───────────────────────────────────────────┐
│                       Backend (Express 5)                        │
│                                                                  │
│  routes/files.ts ─── REST API (9 endpoints)                      │
│       │                                                          │
│       ▼                                                          │
│  VersionManager ──── per-file version history, undo/redo stacks  │
│       │                                                          │
│       ▼                                                          │
│  PersistentSegmentTree ── immutable tree, path-copying,          │
│                           FNV-1a hashing, O(k log n) diff        │
└──────────────────────────────────────────────────────────────────┘
```

---

## API endpoints

| Method | Path                         | Description                             |
|--------|------------------------------|-----------------------------------------|
| POST   | `/api/files`                 | Create file `{ id, content }`           |
| GET    | `/api/files/:id`             | Current content + metadata              |
| GET    | `/api/files/:id/versions`    | All versions with timestamps            |
| GET    | `/api/files/:id/versions/:n` | Content at specific version             |
| POST   | `/api/files/:id/edit`        | Apply edit `{ type, line, content?}`    |
| POST   | `/api/files/:id/undo`        | Undo last edit                          |
| POST   | `/api/files/:id/redo`        | Redo                                    |
| POST   | `/api/files/:id/restore`     | Restore `{ version }` + stack rebuild   |
| GET    | `/api/files/:id/diff?v1&v2`  | Diff two versions                       |

---

## Getting started

```bash
# Terminal 1 — backend
cd backend
npm install
npm run dev          # Express on :3001

# Terminal 2 — frontend
cd frontend
npm install
npm run dev          # Vite on :5173 (proxies /api to :3001)
```

---

## Docker

Requires [Docker](https://docs.docker.com/get-docker/) with Compose (v2: `docker compose`).

From the **repository root**:

```bash
docker compose up --build
```

Open **http://localhost:8080** for the UI. The frontend container serves the production build and forwards `/api` to the backend, matching the dev setup where Vite proxies `/api` to Express. The API is also exposed at **http://localhost:3001** (for example `GET /health`).

---

## Running tests

```bash
cd backend
npm test             # 128 tests (segment tree, version manager, API, edge cases)
```

---

## Project structure

```
persistent-versioned-fs/
├── backend/
│   ├── src/
│   │   ├── core/
│   │   │   ├── types.ts                    # TreeNode, RootNode, EditOp, DiffEntry
│   │   │   ├── persistent-segment-tree.ts  # immutable tree + path-copy + diff
│   │   │   ├── version-manager.ts          # undo/redo stacks, restore logic
│   │   │   ├── index.ts                    # barrel export
│   │   │   └── __tests__/
│   │   │       ├── persistent-segment-tree.test.ts
│   │   │       ├── version-manager.test.ts
│   │   │       └── edge-cases.test.ts
│   │   ├── routes/
│   │   │   ├── files.ts                    # REST API + validation
│   │   │   ├── app.ts                      # Express app factory
│   │   │   └── __tests__/files.test.ts
│   │   └── index.ts
│   ├── Dockerfile
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── src/
│   │   ├── api.ts                          # typed fetch client
│   │   ├── types.ts                        # shared frontend types
│   │   ├── hooks/
│   │   │   ├── useFileManager.ts           # all state + API orchestration
│   │   │   └── useToast.ts                 # toast notification queue
│   │   ├── components/
│   │   │   ├── FileList.tsx + .css
│   │   │   ├── Editor.tsx + .css           # line-numbered, debounced
│   │   │   ├── UndoRedoBar.tsx + .css      # flash animation on restore
│   │   │   ├── VersionTimeline.tsx + .css
│   │   │   ├── DiffViewer.tsx + .css       # color-coded inline diff
│   │   │   └── Toast.tsx + .css
│   │   ├── App.tsx + App.css               # 3-panel layout
│   │   ├── index.css                       # dark theme + primitives
│   │   └── main.tsx
│   ├── Dockerfile
│   ├── nginx.docker.conf                   # static + proxy /api → backend (Compose)
│   ├── package.json
│   └── vite.config.ts                      # proxy /api → :3001 (dev)
├── docker-compose.yml
└── README.md
```

---

## Key design decisions

- **No database** — All state lives in-memory using persistent data structures. The segment tree's structural sharing means 1000 versions of a 1000-line file costs much less than 1000 × 1000 lines of storage.

- **Path-copying over copy-on-write** — Each update allocates only O(log n) new nodes. Siblings are shared by reference. `Object.freeze()` enforces immutability.

- **FNV-1a hashing** — Every node stores a 32-bit content hash computed bottom-up. Two nodes with the same hash have (with high probability) identical subtrees. This enables the diff algorithm to skip entire unchanged subtrees in O(1) per skip.

- **Undo stack rebuild on restore** — When restoring to version N, the undo stack is explicitly set to `[0, 1, …, N]` rather than preserving the full history. This gives predictable undo behavior from the restored point.

- **Editor debouncing** — Line edits are debounced (300ms) on keystroke and committed immediately on blur/Enter to balance responsiveness with API load.

---

## Authors

Archisman and Manan
