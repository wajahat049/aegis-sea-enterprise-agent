import { getConfig, ROLES, type Role } from "../src/config.js";
import { signDevToken } from "../src/api/auth.js";

function parseRole(): Role {
  const idx = process.argv.indexOf("--role");
  const value = idx >= 0 ? process.argv[idx + 1] : "employee";
  if (!ROLES.includes(value as Role)) {
    throw new Error(`--role must be one of ${ROLES.join(", ")}`);
  }
  return value as Role;
}

async function main(): Promise<void> {
  getConfig();
  const role = parseRole();
  const token = await signDevToken([role]);
  console.log(token);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
