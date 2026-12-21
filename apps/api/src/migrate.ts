import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connect } from "./db.js";
import { checkProductionEnv } from "./production.js";

checkProductionEnv(process.env);
const { db, pool } = connect();
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("../drizzle/", import.meta.url)) });
} finally {
  await pool.end();
}
