import { NextResponse } from "next/server";
import { filterUnalerted, markAlerted } from "@/lib/alerts/dedupe";
import { sendDiscordAPlusAlerts } from "@/lib/alerts/discord";
import { runScan } from "@/lib/scanner/pipeline";
import type { APlusSetup } from "@/lib/uw/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  let body: { setups?: APlusSetup[]; force?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const scan =
    body.setups && body.setups.length
      ? null
      : await runScan({ enrich: true, minGrade: "A_PLUS" });

  const setups = (body.setups?.length ? body.setups : scan?.setups ?? []).filter(
    (s) => s.grade === "A_PLUS",
  );

  if (!setups.length) {
    return NextResponse.json({
      ok: true,
      sent: 0,
      skipped: 0,
      message: "No A+ setups to alert",
      mock: scan?.mock ?? false,
    });
  }

  const { fresh, already } = body.force
    ? { fresh: setups, already: 0 }
    : await filterUnalerted(setups);

  if (!fresh.length) {
    return NextResponse.json({
      ok: true,
      sent: 0,
      skipped: already,
      message: "All A+ setups already alerted today",
    });
  }

  const result = await sendDiscordAPlusAlerts(fresh);
  if (result.sent > 0) {
    await markAlerted(fresh.slice(0, result.sent));
  }

  return NextResponse.json({
    ok: !result.error,
    ...result,
    alreadyDeduped: already,
    mock: scan?.mock ?? false,
  });
}