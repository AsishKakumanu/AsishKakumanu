# A+ Flow

Skim Unusual Whales options flow down to a **small A / A+ shortlist** with multi-factor confluence — then push A+ setups to Discord.

Built for tech professionals who do not have time to stare at the full tape, charts, and Greeks all day.

## What it does

1. **Scan** UW [options screener](https://api.unusualwhales.com/api/screener/option-contracts) + [flow alerts](https://api.unusualwhales.com/api/option-trades/flow-alerts) (bullish calls + bearish puts).
2. **Hard-cut** to OTM, ask-side, elevated premium, vol/size &gt; OI style opening pressure.
3. **Score confluence** using market tide, ticker net premium, put/call volume, IV percentile, and RSI.
4. **Surface** only grade **A** and **A+** in a skim UI.
5. **Alert** new A+ setups to a Discord webhook (deduped per contract/day).

Without `UW_API_TOKEN`, the app serves deterministic **demo setups** so the UI is reviewable.

## Setup

```bash
cp .env.example .env.local
# set UW_API_TOKEN and DISCORD_WEBHOOK_URL
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Variable | Required | Purpose |
|---|---|---|
| `UW_API_TOKEN` | for live data | Bearer token from [UW developer settings](https://unusualwhales.com/settings/developer-settings) |
| `DISCORD_WEBHOOK_URL` | for alerts | Discord channel incoming webhook |
| `ALERT_MIN_GRADE` | no | Reserved; Discord path alerts `A_PLUS` only |
| `SCAN_INTERVAL_SEC` | no | UI auto-rescan interval (default 180) |

## API

- `GET /api/scan?minGrade=A&enrich=1` — run the pipeline, return scored setups + UW usage headers snapshot.
- `POST /api/alerts/notify` — send fresh A+ embeds to Discord (optional body `{ "setups": [...], "force": false }`).

## Confluence score (0–100)

| Factor | Why |
|---|---|
| Dual source (screener + flow) | Same idea showing up in two UW products |
| Vol / size &gt; OI | Opening / unusual pressure |
| Premium tier | $250k+ / $500k+ / $1M+ |
| Ask-side aggression | Directional long-premium lean |
| DTE window | Prefer ~7–45 DTE |
| Market tide align | Tape vs market sentiment |
| Ticker net premium | Name-level flow bias |
| Put/call volume | Bullish prefers lower P/C; bearish higher |
| IV percentile | Avoid chasing extreme IV for long premium |
| RSI context | Mild confirmation / avoid hostile extremes |

**A+ ≥ 80**, **A ≥ 70**. UI shows A and A+; Discord gets A+ only.

## Notes

- Educational tooling, not investment advice. Options can lose 100%.
- Enrichment hits several UW endpoints per top ticker — paced for per-minute limits.
- Alert dedupe store lives in `.data/alerted.json` (gitignored).

## Scripts

```bash
npm run dev      # local UI
npm run build    # production build
npm run start    # serve build
npm run lint
```
