import app from "./app";
import { postgres } from "./database/postgres";

const PORT = Number(process.env.PORT) || 3000;
async function startServer() {
  await postgres.query("SELECT 1");
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`UIT Library API running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start UIT Library server:", err);
  process.exit(1);
});
