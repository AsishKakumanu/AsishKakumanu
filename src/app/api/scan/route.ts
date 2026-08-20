import { NextResponse } from "next/server";
import { runScan } from "@/lib/scanner/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const enrich = searchParams.get("enrich") !== "0";
  const minGradeParam = searchParams.get("minGrade");
  const minGrade =
    minGradeParam === "A_PLUS" || minGradeParam === "A" || minGradeParam === "B"
      ? minGradeParam
      : "A";

  try {
    const result = await runScan({ enrich, minGrade });
    return NextResponse.json(result);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Scan failed";
    return NextResponse.json(
      {
        generatedAt: new Date().toISOString(),
        setups: [],
        candidatesConsidered: 0,
        usage: null,
        marketTideBias: null,
        mock: false,
        errors: [message],
      },
      { status: 500 },
    );
  }
}