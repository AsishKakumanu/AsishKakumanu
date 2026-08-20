import {
  getUwToken,
  mergeUsage,
  uwGet,
} from "@/lib/uw/client";
import type {
  FlowAlert,
  InterpolatedIvRow,
  MarketTidePoint,
  NetPremTick,
  OptionsVolumeRow,
  ScanResult,
  ScreenerContract,
  TechnicalPoint,
  TradeDirection,
  UwApiUsage,
} from "@/lib/uw/types";
import {
  flowAlertToCandidate,
  latestIvPercentile,
  latestPcRatio,
  latestRsi,
  marketTideBias,
  mergeCandidates,
  netPremBias,
  scoreCandidate,
  screenerToCandidate,
  type CandidateBase,
  type TickerEnrichment,
} from "@/lib/confluence/scorer";
import { buildMockScan } from "@/lib/scanner/mock";

const SCREEN_LIMIT = 100;
const FLOW_LIMIT = 80;
const MAX_ENRICH_TICKERS = 8;
const MAX_CANDIDATES_TO_SCORE = 40;
const MIN_SCREEN_PREMIUM = 250_000;
const MIN_FLOW_PREMIUM = 100_000;

async function fetchScreener(
  type: "Calls" | "Puts",
): Promise<{ rows: ScreenerContract[]; usage: UwApiUsage }> {
  const { data, usage } = await uwGet<ScreenerContract[]>(
    "/api/screener/option-contracts",
    {
      limit: SCREEN_LIMIT,
      is_otm: true,
      "issue_types[]": ["Common Stock", "ADR"],
      max_dte: 90,
      min_ask_perc: 0.55,
      min_volume: 300,
      min_premium: MIN_SCREEN_PREMIUM,
      type,
      vol_greater_oi: true,
      min_volume_oi_ratio: 1,
    },
  );
  return { rows: Array.isArray(data) ? data : [], usage };
}

async function fetchFlowAlerts(params: {
  is_call?: boolean;
  is_put?: boolean;
}): Promise<{ rows: FlowAlert[]; usage: UwApiUsage }> {
  const { data, usage } = await uwGet<FlowAlert[]>(
    "/api/option-trades/flow-alerts",
    {
      limit: FLOW_LIMIT,
      is_otm: true,
      min_premium: MIN_FLOW_PREMIUM,
      size_greater_oi: true,
      ...params,
    },
  );
  return { rows: Array.isArray(data) ? data : [], usage };
}

async function enrichTicker(ticker: string): Promise<TickerEnrichment> {
  const empty: TickerEnrichment = {
    netPremBias: null,
    netPremDetail: "Skipped",
    pcRatio: null,
    pcDetail: "Skipped",
    ivPercentile: null,
    ivDetail: "Skipped",
    rsi: null,
    rsiDetail: "Skipped",
  };

  try {
    const [netPrem, volume, iv, rsi] = await Promise.all([
      uwGet<NetPremTick[]>(`/api/stock/${ticker}/net-prem-ticks`).catch(
        () => null,
      ),
      uwGet<OptionsVolumeRow[]>(`/api/stock/${ticker}/options-volume`).catch(
        () => null,
      ),
      uwGet<InterpolatedIvRow[]>(`/api/stock/${ticker}/interpolated-iv`).catch(
        () => null,
      ),
      uwGet<TechnicalPoint[]>(
        `/api/stock/${ticker}/technical-indicator/RSI`,
        { interval: "1day", time_period: 14, series_type: "close" },
      ).catch(() => null),
    ]);

    const np = netPremBias(Array.isArray(netPrem?.data) ? netPrem.data : []);
    const pc = latestPcRatio(Array.isArray(volume?.data) ? volume.data : []);
    const ivp = latestIvPercentile(Array.isArray(iv?.data) ? iv.data : []);
    const rs = latestRsi(Array.isArray(rsi?.data) ? rsi.data : []);

    return {
      netPremBias: np.bias,
      netPremDetail: np.detail,
      pcRatio: pc.ratio,
      pcDetail: pc.detail,
      ivPercentile: ivp.percentile,
      ivDetail: ivp.detail,
      rsi: rs.rsi,
      rsiDetail: rs.detail,
    };
  } catch {
    return empty;
  }
}

function hardFilter(c: CandidateBase): boolean {
  if (c.premium < MIN_FLOW_PREMIUM) return false;
  // Prefer ask-side directional buys
  if (!c.askSide) return false;
  // Prefer opening pressure when we know it
  if (!(c.volGreaterOi || c.sizeGreaterOi || c.sources.includes("flow_alert"))) {
    return false;
  }
  if (c.dte != null && c.dte < 2) return false;
  return true;
}

export async function runScan(options?: {
  enrich?: boolean;
  minGrade?: "A_PLUS" | "A" | "B";
}): Promise<ScanResult> {
  const enrich = options?.enrich !== false;
  const minGrade = options?.minGrade ?? "A";
  const token = getUwToken();

  if (!token) {
    return buildMockScan();
  }

  const errors: string[] = [];
  let usage: UwApiUsage | null = null;

  let tideBias: TradeDirection | "neutral" = "neutral";
  let tideDetail = "Market tide unavailable";

  try {
    const tide = await uwGet<MarketTidePoint[]>("/api/market/market-tide", {
      interval_5m: false,
    });
    usage = mergeUsage(usage, tide.usage);
    const m = marketTideBias(Array.isArray(tide.data) ? tide.data : []);
    tideBias = m.bias;
    tideDetail = m.detail;
  } catch (e) {
    errors.push(
      e instanceof Error ? `market-tide: ${e.message}` : "market-tide failed",
    );
  }

  const candidatesRaw: CandidateBase[] = [];

  try {
    const [calls, puts] = await Promise.all([
      fetchScreener("Calls"),
      fetchScreener("Puts"),
    ]);
    usage = mergeUsage(usage, calls.usage);
    usage = mergeUsage(usage, puts.usage);
    for (const row of [...calls.rows, ...puts.rows]) {
      const c = screenerToCandidate(row);
      if (c) candidatesRaw.push(c);
    }
  } catch (e) {
    errors.push(
      e instanceof Error ? `screener: ${e.message}` : "screener failed",
    );
  }

  try {
    const [flowCalls, flowPuts] = await Promise.all([
      fetchFlowAlerts({ is_call: true }),
      fetchFlowAlerts({ is_put: true }),
    ]);
    usage = mergeUsage(usage, flowCalls.usage);
    usage = mergeUsage(usage, flowPuts.usage);
    for (const row of [...flowCalls.rows, ...flowPuts.rows]) {
      const c = flowAlertToCandidate(row);
      if (c) candidatesRaw.push(c);
    }
  } catch (e) {
    errors.push(
      e instanceof Error ? `flow-alerts: ${e.message}` : "flow-alerts failed",
    );
  }

  const merged = mergeCandidates(candidatesRaw).filter(hardFilter);
  const top = merged.slice(0, MAX_CANDIDATES_TO_SCORE);

  const enrichmentByTicker = new Map<string, TickerEnrichment>();
  if (enrich) {
    const tickers = Array.from(new Set(top.map((c) => c.ticker))).slice(
      0,
      MAX_ENRICH_TICKERS,
    );
    for (const ticker of tickers) {
      const enr = await enrichTicker(ticker);
      enrichmentByTicker.set(ticker, enr);
      // light pacing between ticker enrichment batches
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  const gradeRank = { A_PLUS: 3, A: 2, B: 1, C: 0 } as const;
  const minRank = gradeRank[minGrade];

  const setups = top
    .map((c) =>
      scoreCandidate(c, {
        marketBias: tideBias,
        marketDetail: tideDetail,
        enrichment: enrichmentByTicker.get(c.ticker) ?? null,
      }),
    )
    .filter((s) => gradeRank[s.grade] >= minRank)
    .sort((a, b) => b.score - a.score || b.premium - a.premium)
    .slice(0, 15);

  return {
    generatedAt: new Date().toISOString(),
    setups,
    candidatesConsidered: merged.length,
    usage,
    marketTideBias: tideBias,
    mock: false,
    errors,
  };
}