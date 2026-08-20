import assert from "node:assert/strict";
import {
  mergeCandidates,
  scoreCandidate,
  screenerToCandidate,
  flowAlertToCandidate,
} from "../src/lib/confluence/scorer";

const screen = screenerToCandidate({
  ticker_symbol: "NVDA",
  option_symbol: "NVDA260918C00140000",
  type: "Calls",
  strike: 140,
  expires: "2026-09-18",
  dte: 29,
  volume: 10000,
  open_interest: 2000,
  total_premium: 800000,
  ask_side_volume: 7000,
  bid_side_volume: 1000,
  ask_perc: 0.8,
});

const flow = flowAlertToCandidate({
  ticker: "NVDA",
  option_chain: "NVDA260918C00140000",
  type: "call",
  total_premium: 900000,
  total_size: 5000,
  open_interest: 2000,
  ask_side: true,
  tags: ["ask_side"],
});

assert.ok(screen);
assert.ok(flow);

const merged = mergeCandidates([screen, flow]);
assert.equal(merged.length, 1);
assert.equal(merged[0].sources.length, 2);

const setup = scoreCandidate(merged[0], {
  marketBias: "bullish",
  marketDetail: "Tide bullish",
  enrichment: {
    netPremBias: "bullish",
    netPremDetail: "Net call",
    pcRatio: 0.6,
    pcDetail: "P/C 0.60",
    ivPercentile: 45,
    ivDetail: "IV %ile 45",
    rsi: 52,
    rsiDetail: "RSI 52",
  },
});

assert.equal(setup.grade, "A_PLUS");
assert.ok(setup.score >= 80);
console.log("selftest ok", setup.grade, setup.score);