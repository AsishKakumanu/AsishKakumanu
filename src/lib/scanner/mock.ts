import type { APlusSetup, ScanResult } from "@/lib/uw/types";

function mockSetup(partial: Partial<APlusSetup> & Pick<APlusSetup, "id" | "ticker" | "direction" | "side" | "optionSymbol" | "score" | "grade" | "premium" | "summary">): APlusSetup {
  return {
    strike: null,
    expiry: null,
    dte: 21,
    volume: null,
    openInterest: null,
    askPerc: 0.72,
    sources: ["screener", "flow_alert"],
    factors: [
      {
        id: "sources",
        label: "Signal sources",
        points: 15,
        maxPoints: 15,
        detail: "Appears in screener + flow alerts",
        passed: true,
      },
      {
        id: "opening",
        label: "Volume vs OI",
        points: 18,
        maxPoints: 18,
        detail: "Volume/size > open interest (opening pressure)",
        passed: true,
      },
      {
        id: "tide",
        label: "Market tide",
        points: 10,
        maxPoints: 10,
        detail: "Tide aligns with trade direction",
        passed: true,
      },
    ],
    enriched: true,
    ...partial,
  };
}

/** Deterministic demo data when UW_API_TOKEN is unset — so the skim UI is reviewable. */
export function buildMockScan(): ScanResult {
  const setups: APlusSetup[] = [
    mockSetup({
      id: "NVDA-mock-bull",
      ticker: "NVDA",
      direction: "bullish",
      side: "call",
      optionSymbol: "NVDA260918C00140000",
      strike: 140,
      expiry: "2026-09-18",
      dte: 29,
      premium: 1_250_000,
      volume: 12_400,
      openInterest: 3_100,
      score: 88,
      grade: "A_PLUS",
      summary: "Bullish call — screener + flow, vol>OI, tide aligns",
    }),
    mockSetup({
      id: "META-mock-bear",
      ticker: "META",
      direction: "bearish",
      side: "put",
      optionSymbol: "META260918P00550000",
      strike: 550,
      expiry: "2026-09-18",
      dte: 29,
      premium: 680_000,
      volume: 8_200,
      openInterest: 2_400,
      askPerc: 0.68,
      score: 84,
      grade: "A_PLUS",
      summary: "Bearish put — dual source, ask-side, IV ok",
    }),
    mockSetup({
      id: "AAPL-mock-bull",
      ticker: "AAPL",
      direction: "bullish",
      side: "call",
      optionSymbol: "AAPL260828C00225000",
      strike: 225,
      expiry: "2026-08-28",
      dte: 8,
      premium: 410_000,
      volume: 5_600,
      openInterest: 4_900,
      score: 74,
      grade: "A",
      sources: ["flow_alert"],
      summary: "Bullish call — flow alert, opening pressure",
    }),
  ];

  return {
    generatedAt: new Date().toISOString(),
    setups,
    candidatesConsidered: 42,
    usage: null,
    marketTideBias: "bullish",
    mock: true,
    errors: [
      "UW_API_TOKEN not set — showing demo A+ setups. Add your token to .env.local.",
    ],
  };
}