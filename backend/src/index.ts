import { createApp } from "./app";
import { DatabaseClient } from "./db";

const PORT = Number(process.env.PORT) || 3000;

async function start() {
  const db = await DatabaseClient.create();
  const app = createApp(db);

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

start().catch((err) => {
  console.error("Failed to start TableTurn backend:", err);
  process.exit(1);
});
