import { createApp } from "./routes/app.js";

const app = createApp();
const PORT = 3001;

app.listen(PORT, () => {
  console.log(`Backend listening on http://localhost:${PORT}`);
});
