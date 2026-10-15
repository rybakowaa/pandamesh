import { readFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

export async function GET() {
  const reportPath = path.resolve(process.cwd(), "../../docs/PandaMesh-crypto-simulation-v2-ru.pdf");
  const report = await readFile(reportPath);
  return new Response(report, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": "inline; filename=PandaMesh-crypto-simulation-v2-ru.pdf",
      "cache-control": "no-store",
    },
  });
}
