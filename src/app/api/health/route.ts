import { connection } from "next/server";
import { getHealthReport } from "@/modules/health/health";
import { getServices } from "@/server/services";
import pkg from "../../../../package.json";

/** GET /api/health — liveness/readiness probe. No secrets, no external calls. */
export async function GET() {
  await connection(); // always evaluate at request time
  try {
    const { ai, data } = getServices();
    const report = await getHealthReport({ ai, data, version: pkg.version });
    return Response.json(report, {
      status: report.status === "ok" ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    // Configuration errors are reported without details to avoid leaking config.
    return Response.json(
      { status: "error", service: "sanskrit-guru" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
