import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const [action, sourceArg, targetArg] = process.argv.slice(2);
if (!sourceArg || !targetArg || !["export", "restore"].includes(action)) {
  throw new Error("Usage: node scripts/database-snapshot.mjs export <database-directory> <archive.tar.gz> | restore <archive.tar.gz> <new-directory>");
}
const source = resolve(sourceArg);
const target = resolve(targetArg);
try {
  await stat(target);
  throw new Error(`Destination already exists: ${target}`);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

async function fingerprint(directory) {
  const entries = [];
  async function visit(path) {
    for (const entry of (await readdir(path, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) await visit(child);
      else if (entry.isFile()) entries.push([child.slice(directory.length), createHash("sha256").update(await readFile(child)).digest("hex")]);
      else throw new Error(`Unexpected database entry: ${child}`);
    }
  }
  await visit(directory);
  return JSON.stringify(entries);
}

async function counts(db) {
  const { rows } = await db.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
  const result = {};
  for (const { tablename } of rows) {
    const name = '"' + tablename.replaceAll('"', '""') + '"';
    result[tablename] = (await db.query(`SELECT COUNT(*)::int AS count FROM public.${name}`)).rows[0].count;
  }
  return result;
}

if (action === "restore") {
  const db = new PGlite(target, { loadDataDir: new Blob([await readFile(source)]) });
  try { await db.waitReady; console.log(JSON.stringify({ restored: target, tables: await counts(db) })); }
  finally { await db.close(); }
} else {
  const temporary = await mkdtemp(join(tmpdir(), "pandamesh-db-snapshot-"));
  try {
    const before = await fingerprint(source);
    const copy = join(temporary, "database");
    await cp(source, copy, { recursive: true });
    if (before !== await fingerprint(source) || before !== await fingerprint(copy)) {
      throw new Error("Database changed while being copied. Pause API writes and retry.");
    }
    const db = new PGlite(copy);
    let archive, tables;
    try {
      await db.waitReady;
      tables = await counts(db);
      archive = Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer());
    } finally { await db.close(); }
    const restored = new PGlite("memory://", { loadDataDir: new Blob([archive]) });
    try {
      await restored.waitReady;
      if (JSON.stringify(await counts(restored)) !== JSON.stringify(tables)) throw new Error("Restored row counts differ from the snapshot");
    } finally { await restored.close(); }
    await mkdir(resolve(target, ".."), { recursive: true });
    await writeFile(target, archive, { flag: "wx" });
    const metadata = { exportedAt: new Date().toISOString(), source: sourceArg, sha256: createHash("sha256").update(archive).digest("hex"), restoreVerified: true, tables };
    await writeFile(`${target}.json`, JSON.stringify(metadata, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify({ archive: target, bytes: archive.length, tableCount: Object.keys(tables).length, restoreVerified: true }));
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
