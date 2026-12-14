import { getConfig } from "../src/config.js";
import { startServer } from "../src/api/server.js";

getConfig();
startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
