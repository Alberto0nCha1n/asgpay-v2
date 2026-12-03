// Test-only module resolution for `node --test` with Node's built-in TypeScript type stripping.
// Mirrors what Next.js/Turbopack does at build time: "@/..." path alias, extensionless relative imports,
// "server-only" (a no-op outside React client bundles) and "next/server" (CommonJS entry without an exports map).
import { existsSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXT = [".ts", ".tsx", ".js", ".mjs"];

function tryFile(p) {
  if (existsSync(p) && statSync(p).isFile()) return p;
  for (const e of EXT) if (existsSync(p + e)) return p + e;
  for (const e of EXT) if (existsSync(path.join(p, "index" + e))) return path.join(p, "index" + e);
  return null;
}

export async function resolve(specifier, context, next) {
  if (specifier === "server-only") return { url: "data:text/javascript,export{}", shortCircuit: true };
  if (specifier === "next/server") return next("next/server.js", context);
  if (specifier.startsWith("@/")) {
    const f = tryFile(path.join(ROOT, specifier.slice(2)));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const f = tryFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
  }
  return next(specifier, context);
}
