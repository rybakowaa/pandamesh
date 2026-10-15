import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(moduleDirectory, "../../..");

config({ path: resolve(repositoryRoot, ".env"), quiet: true });
config({ path: resolve(repositoryRoot, ".env.local"), override: true, quiet: true });

