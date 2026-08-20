import type { APlusSetup } from "@/lib/uw/types";

function money(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}K`;
  return `$${Math.round(n)}`;
}

function gradeLabel(grade: APlusSetup["grade"]): string {
  if (grade === "A_PLUS") return "A+";
  return grade;
}

export async function sendDiscordAPlusAlerts(
  setups: APlusSetup[],
  opts?: { webhookUrl?: string },
): Promise<{ sent: number; skipped: number; error?: string }> {
  const webhook =
    opts?.webhookUrl?.trim() || process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhook) {
    return {
      sent: 0,
      skipped: setups.length,
      error: "DISCORD_WEBHOOK_URL is not set",
    };
  }

  const aPlus = setups.filter((s) => s.grade === "A_PLUS");
  if (!aPlus.length) {
    return { sent: 0, skipped: 0 };
  }

  // Discord allows up to 10 embeds per message
  const chunk = aPlus.slice(0, 10);
  const embeds = chunk.map((s) => {
    const color = s.direction === "bullish" ? 0x0f7b4a : 0xb42318;
    const factors = s.factors
      .filter((f) => f.passed)
      .slice(0, 5)
      .map((f) => `• ${f.label}: ${f.detail}`)
      .join("\n");

    return {
      title: `${gradeLabel(s.grade)} ${s.direction.toUpperCase()} · ${s.ticker}`,
      description: s.summary,
      color,
      fields: [
        {
          name: "Contract",
          value: `\`${s.optionSymbol}\``,
          inline: false,
        },
        {
          name: "Premium",
          value: money(s.premium),
          inline: true,
        },
        {
          name: "Score",
          value: `${s.score}/100`,
          inline: true,
        },
        {
          name: "Side / DTE",
          value: `${s.side.toUpperCase()}${s.dte != null ? ` · ${s.dte}D` : ""}`,
          inline: true,
        },
        {
          name: "Confluence",
          value: factors || "See app for details",
          inline: false,
        },
      ],
      footer: {
        text: `Sources: ${s.sources.join(" + ")} · A+ Flow`,
      },
      timestamp: new Date().toISOString(),
    };
  });

  const res = await fetch(webhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: `**${chunk.length} A+ setup${chunk.length === 1 ? "" : "s"}** ready to skim`,
      embeds,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    return {
      sent: 0,
      skipped: chunk.length,
      error: `Discord ${res.status}: ${body.slice(0, 200)}`,
    };
  }

  return { sent: chunk.length, skipped: Math.max(0, aPlus.length - chunk.length) };
}