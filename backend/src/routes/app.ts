/**
 * Express app factory.
 *
 * Separated from index.ts so tests can import the app without starting
 * the HTTP listener, and optionally inject a fresh VersionManager.
 *
 * @module
 */

import express from "express";
import cors from "cors";
import { VersionManager } from "../core/version-manager.js";
import { createFilesRouter } from "./files.js";

/**
 * Build a fully-configured Express app.
 *
 * @param vm — optional VersionManager; a default is created if omitted
 */
export function createApp(vm: VersionManager = new VersionManager()) {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/files", createFilesRouter(vm));

  return app;
}
