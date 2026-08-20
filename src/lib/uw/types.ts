export type OptionSide = "call" | "put";
export type TradeDirection = "bullish" | "bearish";
export type SetupGrade = "A_PLUS" | "A" | "B" | "C";

export interface UwApiUsage {
  daily: {
    limit: number | null;
    used: number | null;
    remaining: number | null;
    percentUsed: number | null;
  };
  perMinute: {
    used: number | null;
    remaining: number | null;
    resetsInSeconds: number | null;
  };
}

export interface ScreenerContract {
  ticker_symbol?: string;
  option_symbol?: string;
  type?: string;
  strike?: number | string;
  expires?: string;
  dte?: number | string;
  volume?: number | string;
  open_interest?: number | string;
  premium?: number | string;
  total_premium?: number | string;
  ask_side_volume?: number | string;
  bid_side_volume?: number | string;
  mid_volume?: number | string;
  avg_price?: number | string;
  volume_oi_ratio?: number | string;
  ask_perc?: number | string;
  [key: string]: unknown;
}

export interface FlowAlert {
  ticker?: string;
  ticker_symbol?: string;
  option_chain?: string;
  option_symbol?: string;
  type?: string;
  strike?: number | string;
  expiry?: string;
  expires?: string;
  total_premium?: number | string;
  premium?: number | string;
  total_size?: number | string;
  volume?: number | string;
  open_interest?: number | string;
  ask_side?: boolean | string;
  bid_side?: boolean | string;
  tags?: string[];
  has_floor?: boolean;
  [key: string]: unknown;
}

export interface MarketTidePoint {
  timestamp?: string | number;
  net_call_premium?: number | string;
  net_put_premium?: number | string;
  net_volume?: number | string;
  [key: string]: unknown;
}

export interface NetPremTick {
  timestamp?: string | number;
  net_call_premium?: number | string;
  net_put_premium?: number | string;
  call_volume?: number | string;
  put_volume?: number | string;
  [key: string]: unknown;
}

export interface OptionsVolumeRow {
  date?: string;
  call_volume?: number | string;
  put_volume?: number | string;
  call_premium?: number | string;
  put_premium?: number | string;
  [key: string]: unknown;
}

export interface InterpolatedIvRow {
  date?: string;
  iv?: number | string;
  iv_percentile_1y?: number | string;
  iv_rank_1y?: number | string;
  [key: string]: unknown;
}

export interface TechnicalPoint {
  timestamp?: string | number;
  value?: number | string;
  rsi?: number | string;
  [key: string]: unknown;
}

export interface ConfluenceFactor {
  id: string;
  label: string;
  points: number;
  maxPoints: number;
  detail: string;
  passed: boolean;
}

export interface APlusSetup {
  id: string;
  ticker: string;
  direction: TradeDirection;
  side: OptionSide;
  optionSymbol: string;
  strike: number | null;
  expiry: string | null;
  dte: number | null;
  premium: number;
  volume: number | null;
  openInterest: number | null;
  askPerc: number | null;
  sources: Array<"screener" | "flow_alert">;
  score: number;
  grade: SetupGrade;
  factors: ConfluenceFactor[];
  summary: string;
  enriched: boolean;
}

export interface ScanResult {
  generatedAt: string;
  setups: APlusSetup[];
  candidatesConsidered: number;
  usage: UwApiUsage | null;
  marketTideBias: TradeDirection | "neutral" | null;
  mock: boolean;
  errors: string[];
}