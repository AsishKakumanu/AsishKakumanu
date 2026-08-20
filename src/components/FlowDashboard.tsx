"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { APlusSetup, ScanResult, SetupGrade } from "@/lib/uw/types";

function money(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${Math.round(n)}`;
}

function gradeLabel(g: SetupGrade): string {
  return g === "A_PLUS" ? "A+" : g;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function FlowDashboard() {
  const [data, setData] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notifyMsg, setNotifyMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "bullish" | "bearish">("all");
  const [isPending, startTransition] = useTransition();
  const [notifying, setNotifying] = useState(false);

  const intervalSec = Number(process.env.NEXT_PUBLIC_SCAN_INTERVAL_SEC || 180);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/scan?minGrade=A", { cache: "no-store" });
      const json = (await res.json()) as ScanResult;
      if (!res.ok) {
        setError(json.errors?.[0] || "Scan failed");
      }
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error");
    }
  }, []);

  useEffect(() => {
    startTransition(() => {
      void load();
    });
  }, [load]);

  useEffect(() => {
    if (!Number.isFinite(intervalSec) || intervalSec < 30) return;
    const id = window.setInterval(() => {
      void load();
    }, intervalSec * 1000);
    return () => window.clearInterval(id);
  }, [intervalSec, load]);

  const visible = useMemo(() => {
    const list = data?.setups ?? [];
    if (filter === "all") return list;
    return list.filter((s) => s.direction === filter);
  }, [data, filter]);

  const aPlusCount = data?.setups.filter((s) => s.grade === "A_PLUS").length ?? 0;

  async function onRefresh() {
    startTransition(() => {
      void load();
    });
  }

  async function onNotify() {
    setNotifying(true);
    setNotifyMsg(null);
    try {
      const res = await fetch("/api/alerts/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          setups: (data?.setups ?? []).filter((s) => s.grade === "A_PLUS"),
        }),
      });
      const json = (await res.json()) as {
        sent?: number;
        error?: string;
        message?: string;
        alreadyDeduped?: number;
      };
      if (json.error) setNotifyMsg(json.error);
      else if (json.sent)
        setNotifyMsg(`Sent ${json.sent} A+ alert${json.sent === 1 ? "" : "s"} to Discord`);
      else setNotifyMsg(json.message || "Nothing new to alert");
    } catch (e) {
      setNotifyMsg(e instanceof Error ? e.message : "Notify failed");
    } finally {
      setNotifying(false);
    }
  }

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-glow" aria-hidden />
        <p className="brand">A+ Flow</p>
        <h1 className="headline">High-confluence options only</h1>
        <p className="lede">
          Screener + flow alerts, scored against tide, net premium, P/C, IV, and RSI.
          Skim the shortlist — skip the noise.
        </p>
        <div className="actions">
          <button type="button" className="btn primary" onClick={onRefresh} disabled={isPending}>
            {isPending ? "Scanning…" : "Rescan"}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={onNotify}
            disabled={notifying || aPlusCount === 0}
          >
            {notifying ? "Sending…" : "Push A+ to Discord"}
          </button>
          <div className="segment" role="group" aria-label="Direction filter">
            {(["all", "bullish", "bearish"] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={filter === f ? "seg active" : "seg"}
                onClick={() => setFilter(f)}
              >
                {f === "all" ? "Both" : f[0].toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>
        </div>
        <div className="meta-row">
          <span>
            {data
              ? `Updated ${formatTime(data.generatedAt)} · ${data.candidatesConsidered} cut → ${visible.length} shown`
              : "Waiting for first scan"}
          </span>
          {data?.marketTideBias && (
            <span className={`tide tide-${data.marketTideBias}`}>
              Tide {data.marketTideBias}
            </span>
          )}
          {data?.mock && <span className="badge-demo">Demo data</span>}
          {data?.usage?.daily.used != null && data.usage.daily.limit != null && (
            <span className="usage">
              UW {data.usage.daily.used}/{data.usage.daily.limit}
            </span>
          )}
        </div>
        {(error || notifyMsg || data?.errors?.[0]) && (
          <p className="status-line">
            {error || notifyMsg || data?.errors?.[0]}
          </p>
        )}
      </header>

      <section className="list" aria-live="polite">
        {visible.length === 0 && !isPending && (
          <p className="empty">No A / A+ setups right now. Rescan after the next flow burst.</p>
        )}
        {visible.map((s, i) => (
          <SetupRow key={s.id} setup={s} index={i} />
        ))}
      </section>
    </div>
  );
}

function SetupRow({ setup, index }: { setup: APlusSetup; index: number }) {
  const [open, setOpen] = useState(false);
  const isPlus = setup.grade === "A_PLUS";

  return (
    <article
      className={`row ${setup.direction} ${isPlus ? "plus" : ""}`}
      style={{ animationDelay: `${index * 40}ms` }}
    >
      <button type="button" className="row-main" onClick={() => setOpen((v) => !v)}>
        <div className="grade-col">
          <span className="grade">{gradeLabel(setup.grade)}</span>
          <span className="score">{setup.score}</span>
        </div>
        <div className="core">
          <div className="title-line">
            <span className="ticker">{setup.ticker}</span>
            <span className={`dir dir-${setup.direction}`}>
              {setup.direction}
            </span>
            <span className="side">{setup.side}</span>
          </div>
          <p className="summary">{setup.summary}</p>
          <div className="chips">
            <span>{money(setup.premium)}</span>
            {setup.dte != null && <span>{setup.dte} DTE</span>}
            {setup.strike != null && <span>Strike {setup.strike}</span>}
            <span>{setup.sources.join(" · ")}</span>
          </div>
        </div>
        <span className="chev" aria-hidden>
          {open ? "−" : "+"}
        </span>
      </button>
      {open && (
        <div className="factors">
          <p className="contract mono">{setup.optionSymbol}</p>
          <ul>
            {setup.factors.map((f) => (
              <li key={f.id} className={f.passed ? "pass" : "fail"}>
                <span className="f-label">
                  {f.label}{" "}
                  <em>
                    {f.points}/{f.maxPoints}
                  </em>
                </span>
                <span className="f-detail">{f.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}