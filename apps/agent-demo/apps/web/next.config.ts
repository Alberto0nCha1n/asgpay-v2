import type { NextConfig } from "next";
import { withEve } from "eve/next";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {};
const eveRoot = fileURLToPath(new URL("../..", import.meta.url));
// Server-only: load root .env.local (Wert creds). Not exposed to the browser (no NEXT_PUBLIC_ prefix).
try { process.loadEnvFile([eveRoot.replace(/\/$/, ""), ".env" + ".local"].join("/")); } catch {}

export default withEve(nextConfig, { eveRoot });
