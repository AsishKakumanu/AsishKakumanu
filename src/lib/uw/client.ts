import type { UwApiUsage } from "./types";

const BASE_URL = "https://api.unusualwhales.com";
const CLIENT_ID = "100001";

export class UwApiError extends Error {
  status: number;
  body: string;

  constructor(status: number, body: string) {
    super(`UW API ${status}: ${body.slice(0, 200)}`);
    this.status = status;
    this.body = body;
  }
}

function safeInt(val: string | null): number | null {
  if (val == null || val === "") return null;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) ? n : null;
}

export function parseUsage(headers: Headers): UwApiUsage {
  const dailyLimit = safeInt(headers.get("x-uw-token-req-limit"));
  const dailyUsed = safeInt(headers.get("x-uw-daily-req-count"));
  const minuteRemaining = safeInt(headers.get("x-uw-req-per-minute-remaining"));
  const minuteUsed = safeInt(headers.get("x-uw-minute-req-counter"));
  const minuteResetMs = safeInt(headers.get("x-uw-req-per-minute-reset"));

  return {
    daily: {
      limit: dailyLimit,
      used: dailyUsed,
      remaining:
        dailyLimit != null && dailyUsed != null ? dailyLimit - dailyUsed : null,
      percentUsed:
        dailyLimit != null && dailyUsed != null && dailyLimit > 0
          ? Math.round((dailyUsed / dailyLimit) * 1000) / 10
          : null,
    },
    perMinute: {
      used: minuteUsed,
      remaining: minuteRemaining,
      resetsInSeconds:
        minuteResetMs != null ? Math.round(minuteResetMs / 100) / 10 : null,
    },
  };
}

export function getUwToken(): string | null {
  const token = process.env.UW_API_TOKEN?.trim();
  return token || null;
}

export type UwGetResult<T> = {
  data: T;
  usage: UwApiUsage;
};

async function sleep(ms: number) {
  await new Promise((r) => setTimeout(r, ms));
}

/**
 * Authenticated GET against Unusual Whales REST API.
 * Respects per-minute remaining via optional pacing when usage is low.
 */
export async function uwGet<T = unknown>(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null | Array<string | number | boolean>>,
  opts?: { token?: string; retries?: number },
): Promise<UwGetResult<T>> {
  const token = opts?.token ?? getUwToken();
  if (!token) {
    throw new UwApiError(401, "UW_API_TOKEN is not set");
  }

  const url = new URL(path.startsWith("http") ? path : `${BASE_URL}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value == null || value === "") continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          url.searchParams.append(key, String(item));
        }
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const retries = opts?.retries ?? 2;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${token}`,
        "UW-CLIENT-API-ID": CLIENT_ID,
      },
      cache: "no-store",
    });

    const usage = parseUsage(res.headers);

    if (res.status === 429) {
      const waitSec = usage.perMinute.resetsInSeconds ?? 5;
      if (attempt < retries) {
        await sleep(Math.ceil(waitSec * 1000) + 250);
        continue;
      }
      const body = await res.text();
      throw new UwApiError(429, body);
    }

    if (!res.ok) {
      const body = await res.text();
      throw new UwApiError(res.status, body);
    }

    // Soft throttle when near minute cap
    if (usage.perMinute.remaining != null && usage.perMinute.remaining <= 4) {
      await sleep((usage.perMinute.resetsInSeconds ?? 2) * 1000 + 100);
    }

    const json = (await res.json()) as { data?: T } | T;
    const data =
      json && typeof json === "object" && "data" in json
        ? ((json as { data: T }).data ?? (json as T))
        : (json as T);

    return { data, usage };
  }

  throw lastError instanceof Error ? lastError : new Error("UW request failed");
}

export function mergeUsage(
  a: UwApiUsage | null,
  b: UwApiUsage | null,
): UwApiUsage | null {
  if (!a) return b;
  if (!b) return a;
  // Prefer the latest snapshot (higher daily used)
  const aUsed = a.daily.used ?? -1;
  const bUsed = b.daily.used ?? -1;
  return bUsed >= aUsed ? b : a;
}

export function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const n = Number(String(value).replace(/[,$]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function str(value: unknown): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s.length ? s : null;
}

export function boolish(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const v = value.toLowerCase();
    return v === "true" || v === "1" || v === "yes";
  }
  return false;
}