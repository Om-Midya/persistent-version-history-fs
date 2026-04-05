# persistent-versioned-fs

A versioned, in-memory filesystem powered by persistent data structures.

## Stack

- **Frontend:** React + Vite (TypeScript)
- **Backend:** Node.js + Express (TypeScript)
- **Storage:** In-memory persistent data structures (no database)

## Getting started

### Backend

```bash
cd backend
npm install
npm run dev       # starts dev server on :3001
```

### Frontend

```bash
cd frontend
npm install
npm run dev       # starts Vite dev server on :5173
```

## Project structure

```
persistent-versioned-fs/
├── backend/
│   ├── src/
│   │   ├── core/          # persistent segment tree + version graph
│   │   ├── routes/        # REST API
│   │   └── index.ts
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/    # UI components
│   │   ├── hooks/         # custom React hooks
│   │   └── App.tsx
│   └── package.json
└── README.md
```
