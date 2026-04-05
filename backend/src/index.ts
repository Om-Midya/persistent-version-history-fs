import express from "express";
import cors from "cors";

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// TODO: mount route modules from ./routes

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
