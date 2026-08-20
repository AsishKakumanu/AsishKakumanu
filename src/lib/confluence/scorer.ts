import type {
  APlusSetup,
  ConfluenceFactor,
  FlowAlert,
  InterpolatedIvRow,
  MarketTidePoint,
  NetPremTick,
  OptionsVolumeRow,
  ScreenerContract,
  SetupGrade,
  TechnicalPoint,
  TradeDirection,
} from "@/lib/uw/types";
import { boolish, num, str } from "@/lib/uw/client";

export interface CandidateBase {
  ticker: string;
  side: "call" | "put";
  direction: TradeDirection;
  optionSymbol: string;
  strike: number | null;
  expiry: string | null;
  dte: number | null;
  premium: number;
  volume: number | null;
  openInterest: number | null;
  askPerc: number | null;
  sources: Array<"screener" | "flow_alert">;
  volGreaterOi: boolean;
  sizeGreaterOi: boolean;
  askSide: boolean;
  tags: string[];
}

export interface TickerEnrichment {
  netPremBias: TradeDirection | "neutral" | null;
  netPremDetail: string;
  pcRatio: number | null;
  pcDetail: string;
  ivPercentile: number | null;
  ivDetail: string;
  rsi: number | null;
  rsiDetail: string;
}

function sideFromType(type: unknown): "call" | "put" | null {
  const t = str(type)?.toLowerCase();
  if (!t) return null;
  if (t.includes("call")) return "call";
  if (t.includes("put")) return "put";
  return null;
}

function directionForSide(side: "call" | "put"): TradeDirection {
  return side === "call" ? "bullish" : "bearish";
}

function parseExpiry(raw: string | null): string | null {
  if (!raw) return null;
  // Normalize to YYYY-MM-DD when possible
  const m = raw.match(/(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  return raw;
}

export function screenerToCandidate(row: ScreenerContract): CandidateBase | null {
  const ticker = str(row.ticker_symbol)?.toUpperCase();
  const side = sideFromType(row.type);
  const optionSymbol = str(row.option_symbol) ?? "";
  const premium = num(row.total_premium) ?? num(row.premium) ?? 0;
  if (!ticker || !side || premium <= 0) return null;

  const volume = num(row.volume);
  const oi = num(row.open_interest);
  const askVol = num(row.ask_side_volume) ?? 0;
  const bidVol = num(row.bid_side_volume) ?? 0;
  const totalSide = askVol + bidVol;
  const askPerc =
    num(row.ask_perc) ??
    (totalSide > 0 ? askVol / totalSide : null);

  return {
    ticker,
    side,
    direction: directionForSide(side),
    optionSymbol: optionSymbol || `${ticker}-${side}`,
    strike: num(row.strike),
    expiry: parseExpiry(str(row.expires)),
    dte: num(row.dte),
    premium,
    volume,
    openInterest: oi,
    askPerc,
    sources: ["screener"],
    volGreaterOi: volume != null && oi != null ? volume > oi : false,
    sizeGreaterOi: false,
    askSide: askPerc != null ? askPerc >= 0.55 : askVol > bidVol,
    tags: [],
  };
}

export function flowAlertToCandidate(row: FlowAlert): CandidateBase | null {
  const ticker = (str(row.ticker) ?? str(row.ticker_symbol))?.toUpperCase();
  const side = sideFromType(row.type);
  const optionSymbol =
    str(row.option_chain) ?? str(row.option_symbol) ?? "";
  const premium = num(row.total_premium) ?? num(row.premium) ?? 0;
  if (!ticker || !side || premium <= 0) return null;

  const volume = num(row.volume) ?? num(row.total_size);
  const oi = num(row.open_interest);
  const tags = Array.isArray(row.tags) ? row.tags.map(String) : [];
  const askSide =
    boolish(row.ask_side) ||
    tags.some((t) => /ask/i.test(t)) ||
    (!boolish(row.bid_side) && !tags.some((t) => /bid/i.test(t)));

  return {
    ticker,
    side,
    direction: directionForSide(side),
    optionSymbol: optionSymbol || `${ticker}-${side}`,
    strike: num(row.strike),
    expiry: parseExpiry(str(row.expiry) ?? str(row.expires)),
    dte: null,
    premium,
    volume,
    openInterest: oi,
    askPerc: askSide ? 0.7 : 0.3,
    sources: ["flow_alert"],
    volGreaterOi: volume != null && oi != null ? volume > oi : false,
    sizeGreaterOi:
      volume != null && oi != null
        ? volume > oi
        : tags.some((t) => /size.?greater.?oi|sweep|unusual/i.test(t)),
    askSide,
    tags,
  };
}

export function mergeCandidates(list: CandidateBase[]): CandidateBase[] {
  const map = new Map<string, CandidateBase>();
  for (const c of list) {
    const key = `${c.ticker}|${c.optionSymbol}|${c.side}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...c });
      continue;
    }
    const sources = Array.from(new Set([...prev.sources, ...c.sources])) as CandidateBase["sources"];
    map.set(key, {
      ...prev,
      premium: Math.max(prev.premium, c.premium),
      volume: Math.max(prev.volume ?? 0, c.volume ?? 0) || prev.volume,
      openInterest: prev.openInterest ?? c.openInterest,
      askPerc: prev.askPerc ?? c.askPerc,
      dte: prev.dte ?? c.dte,
      expiry: prev.expiry ?? c.expiry,
      strike: prev.strike ?? c.strike,
      volGreaterOi: prev.volGreaterOi || c.volGreaterOi,
      sizeGreaterOi: prev.sizeGreaterOi || c.sizeGreaterOi,
      askSide: prev.askSide || c.askSide,
      sources,
      tags: Array.from(new Set([...prev.tags, ...c.tags])),
    });
  }
  return Array.from(map.values()).sort((a, b) => b.premium - a.premium);
}

export function marketTideBias(
  points: MarketTidePoint[],
): { bias: TradeDirection | "neutral"; detail: string } {
  if (!points.length) return { bias: "neutral", detail: "No market tide data" };
  const last = points[points.length - 1];
  const call = num(last.net_call_premium) ?? 0;
  const put = num(last.net_put_premium) ?? 0;
  const net = call - put;
  if (Math.abs(net) < 50_000) {
    return { bias: "neutral", detail: `Tide flat (net $${Math.round(net).toLocaleString()})` };
  }
  if (net > 0) {
    return {
      bias: "bullish",
      detail: `Tide bullish (net call $${Math.round(net).toLocaleString()})`,
    };
  }
  return {
    bias: "bearish",
    detail: `Tide bearish (net put $${Math.round(Math.abs(net)).toLocaleString()})`,
  };
}

export function netPremBias(
  ticks: NetPremTick[],
): { bias: TradeDirection | "neutral"; detail: string } {
  if (!ticks.length) return { bias: "neutral", detail: "No net premium ticks" };
  const slice = ticks.slice(-12);
  let call = 0;
  let put = 0;
  for (const t of slice) {
    call += num(t.net_call_premium) ?? 0;
    put += num(t.net_put_premium) ?? 0;
  }
  const net = call - put;
  if (Math.abs(net) < 25_000) {
    return { bias: "neutral", detail: "Ticker net premium mixed" };
  }
  if (net > 0) {
    return {
      bias: "bullish",
      detail: `Net call premium $${Math.round(net).toLocaleString()}`,
    };
  }
  return {
    bias: "bearish",
    detail: `Net put premium $${Math.round(Math.abs(net)).toLocaleString()}`,
  };
}

export function latestPcRatio(rows: OptionsVolumeRow[]): {
  ratio: number | null;
  detail: string;
} {
  if (!rows.length) return { ratio: null, detail: "No options volume" };
  const last = rows[rows.length - 1];
  const calls = num(last.call_volume) ?? 0;
  const puts = num(last.put_volume) ?? 0;
  if (calls <= 0) return { ratio: null, detail: "No call volume" };
  const ratio = puts / calls;
  return {
    ratio,
    detail: `P/C ${ratio.toFixed(2)} (puts ${puts.toLocaleString()} / calls ${calls.toLocaleString()})`,
  };
}

export function latestIvPercentile(rows: InterpolatedIvRow[]): {
  percentile: number | null;
  detail: string;
} {
  if (!rows.length) return { percentile: null, detail: "No IV series" };
  const last = rows[rows.length - 1];
  const pct = num(last.iv_percentile_1y) ?? num(last.iv_rank_1y);
  const iv = num(last.iv);
  if (pct == null) {
    return {
      percentile: null,
      detail: iv != null ? `IV ${iv.toFixed(1)} (no percentile)` : "No IV percentile",
    };
  }
  return {
    percentile: pct,
    detail: `IV %ile ${pct.toFixed(0)}${iv != null ? ` (IV ${iv.toFixed(1)})` : ""}`,
  };
}

export function latestRsi(points: TechnicalPoint[]): {
  rsi: number | null;
  detail: string;
} {
  if (!points.length) return { rsi: null, detail: "No RSI" };
  const last = points[points.length - 1];
  const rsi = num(last.rsi) ?? num(last.value);
  if (rsi == null) return { rsi: null, detail: "No RSI value" };
  return { rsi, detail: `RSI ${rsi.toFixed(1)}` };
}

function gradeFromScore(score: number): SetupGrade {
  if (score >= 80) return "A_PLUS";
  if (score >= 70) return "A";
  if (score >= 55) return "B";
  return "C";
}

function factor(
  id: string,
  label: string,
  points: number,
  maxPoints: number,
  detail: string,
  passed: boolean,
): ConfluenceFactor {
  return { id, label, points, maxPoints, detail, passed };
}

export function scoreCandidate(
  c: CandidateBase,
  opts: {
    marketBias: TradeDirection | "neutral";
    marketDetail: string;
    enrichment?: TickerEnrichment | null;
  },
): APlusSetup {
  const factors: ConfluenceFactor[] = [];
  let score = 0;

  // Dual source confluence (screener + flow alert)
  const dual = c.sources.length >= 2;
  const dualPts = dual ? 15 : c.sources.includes("flow_alert") ? 8 : 6;
  factors.push(
    factor(
      "sources",
      "Signal sources",
      dualPts,
      15,
      dual
        ? "Appears in screener + flow alerts"
        : `Source: ${c.sources.join(", ")}`,
      dual || c.sources.includes("flow_alert"),
    ),
  );
  score += dualPts;

  // Opening / unusual size
  const opening = c.volGreaterOi || c.sizeGreaterOi;
  const openPts = opening ? 18 : 4;
  factors.push(
    factor(
      "opening",
      "Volume vs OI",
      openPts,
      18,
      opening ? "Volume/size > open interest (opening pressure)" : "No clear vol>OI",
      opening,
    ),
  );
  score += openPts;

  // Premium tier
  let premPts = 0;
  let premDetail = `Premium $${Math.round(c.premium).toLocaleString()}`;
  if (c.premium >= 1_000_000) {
    premPts = 15;
    premDetail += " (whale tier)";
  } else if (c.premium >= 500_000) {
    premPts = 12;
    premDetail += " (large)";
  } else if (c.premium >= 250_000) {
    premPts = 9;
    premDetail += " (elevated)";
  } else if (c.premium >= 100_000) {
    premPts = 5;
  }
  factors.push(
    factor("premium", "Premium size", premPts, 15, premDetail, premPts >= 9),
  );
  score += premPts;

  // Aggression: ask-side for directional long premium
  const aggressionOk = c.askSide;
  const aggPts = aggressionOk ? 12 : 2;
  factors.push(
    factor(
      "aggression",
      "Ask-side aggression",
      aggPts,
      12,
      aggressionOk
        ? `Ask-leaning${c.askPerc != null ? ` (${Math.round(c.askPerc * 100)}%)` : ""}`
        : "Not ask-dominant (possible sell/close)",
      aggressionOk,
    ),
  );
  score += aggPts;

  // DTE window: prefer 7–45 for swing A+ (not 0DTE lottery, not far leaps)
  let dtePts = 4;
  let dteDetail = c.dte != null ? `${c.dte} DTE` : "DTE unknown";
  let dtePass = false;
  if (c.dte != null) {
    if (c.dte >= 7 && c.dte <= 45) {
      dtePts = 10;
      dtePass = true;
      dteDetail += " (sweet spot)";
    } else if (c.dte >= 5 && c.dte <= 90) {
      dtePts = 6;
      dtePass = true;
    } else if (c.dte < 3) {
      dtePts = 1;
      dteDetail += " (0–2 DTE — lottery risk)";
    }
  }
  factors.push(factor("dte", "DTE window", dtePts, 10, dteDetail, dtePass));
  score += dtePts;

  // Market tide alignment
  const tideAligned =
    opts.marketBias !== "neutral" && opts.marketBias === c.direction;
  const tidePts = tideAligned ? 10 : opts.marketBias === "neutral" ? 4 : 0;
  factors.push(
    factor(
      "tide",
      "Market tide",
      tidePts,
      10,
      opts.marketDetail +
        (tideAligned ? " — aligns" : opts.marketBias === "neutral" ? "" : " — against"),
      tideAligned || opts.marketBias === "neutral",
    ),
  );
  score += tidePts;

  // Enrichment factors (optional — still score without them)
  const enr = opts.enrichment;
  if (enr) {
    const npAligned =
      enr.netPremBias != null &&
      enr.netPremBias !== "neutral" &&
      enr.netPremBias === c.direction;
    const npPts = npAligned ? 10 : enr.netPremBias === "neutral" ? 3 : 0;
    factors.push(
      factor(
        "net_prem",
        "Ticker net premium",
        npPts,
        10,
        enr.netPremDetail,
        npAligned || enr.netPremBias === "neutral",
      ),
    );
    score += npPts;

    // P/C: bullish prefers lower put/call; bearish prefers higher
    let pcPts = 2;
    let pcPass = false;
    if (enr.pcRatio != null) {
      if (c.direction === "bullish" && enr.pcRatio <= 0.85) {
        pcPts = 8;
        pcPass = true;
      } else if (c.direction === "bearish" && enr.pcRatio >= 1.1) {
        pcPts = 8;
        pcPass = true;
      } else if (
        (c.direction === "bullish" && enr.pcRatio <= 1.05) ||
        (c.direction === "bearish" && enr.pcRatio >= 0.9)
      ) {
        pcPts = 4;
        pcPass = true;
      } else {
        pcPts = 0;
      }
    }
    factors.push(
      factor("pc", "Put/call volume", pcPts, 8, enr.pcDetail, pcPass),
    );
    score += pcPts;

    // IV percentile: prefer not chasing extreme IV for long premium
    let ivPts = 2;
    let ivPass = false;
    if (enr.ivPercentile != null) {
      if (enr.ivPercentile <= 60) {
        ivPts = 8;
        ivPass = true;
      } else if (enr.ivPercentile <= 75) {
        ivPts = 5;
        ivPass = true;
      } else if (enr.ivPercentile >= 90) {
        ivPts = 0;
      } else {
        ivPts = 2;
      }
    }
    factors.push(
      factor("iv", "IV percentile", ivPts, 8, enr.ivDetail, ivPass),
    );
    score += ivPts;

    // RSI: mild confirmation / avoid extremes against trade
    let rsiPts = 2;
    let rsiPass = false;
    if (enr.rsi != null) {
      if (c.direction === "bullish") {
        if (enr.rsi >= 40 && enr.rsi <= 68) {
          rsiPts = 6;
          rsiPass = true;
        } else if (enr.rsi < 35) {
          rsiPts = 5;
          rsiPass = true; // oversold bounce potential
        } else if (enr.rsi > 75) {
          rsiPts = 0;
        } else {
          rsiPts = 3;
        }
      } else {
        if (enr.rsi >= 32 && enr.rsi <= 60) {
          rsiPts = 6;
          rsiPass = true;
        } else if (enr.rsi > 65) {
          rsiPts = 5;
          rsiPass = true; // overbought fade potential
        } else if (enr.rsi < 25) {
          rsiPts = 0;
        } else {
          rsiPts = 3;
        }
      }
    }
    factors.push(factor("rsi", "RSI context", rsiPts, 6, enr.rsiDetail, rsiPass));
    score += rsiPts;
  } else {
    // Without enrichment, cap expectations — small placeholder points already via base
    factors.push(
      factor(
        "enrichment",
        "Ticker confluence",
        0,
        32,
        "Not enriched (rate-limit budget)",
        false,
      ),
    );
  }

  // Normalize to 0–100 relative to theoretical max ~112; clamp
  const normalized = Math.min(100, Math.round((score / 112) * 100));
  const grade = gradeFromScore(normalized);

  const passed = factors.filter((f) => f.passed).map((f) => f.label);
  const summary = `${c.direction === "bullish" ? "Bullish" : "Bearish"} ${c.side} — ${passed.slice(0, 3).join(", ") || "limited confluence"}`;

  return {
    id: `${c.ticker}-${c.optionSymbol}-${c.direction}`,
    ticker: c.ticker,
    direction: c.direction,
    side: c.side,
    optionSymbol: c.optionSymbol,
    strike: c.strike,
    expiry: c.expiry,
    dte: c.dte,
    premium: c.premium,
    volume: c.volume,
    openInterest: c.openInterest,
    askPerc: c.askPerc,
    sources: c.sources,
    score: normalized,
    grade,
    factors,
    summary,
    enriched: Boolean(enr),
  };
}