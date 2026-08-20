import { createHash } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import type { APlusSetup } from "@/lib/uw/types";

const STORE_PATH = path.join(process.cwd(), ".data", "alerted.json");

type Store = {
  /** setup id -> ISO day it was alerted */
  alerted: Record<string, string>;
};

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function fingerprint(setup: APlusSetup): string {
  const raw = `${setup.ticker}|${setup.optionSymbol}|${setup.direction}|${setup.grade}`;
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

async function readStore(): Promise<Store> {
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    return JSON.parse(raw) as Store;
  } catch {
    return { alerted: {} };
  }
}

async function writeStore(store: Store): Promise<void> {
  await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
  await fs.writeFile(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
}

/** Returns setups that have not been Discord-alerted yet today. */
export async function filterUnalerted(
  setups: APlusSetup[],
): Promise<{ fresh: APlusSetup[]; already: number }> {
  const store = await readStore();
  const day = todayKey();
  const fresh: APlusSetup[] = [];
  let already = 0;

  for (const s of setups) {
    const fp = fingerprint(s);
    if (store.alerted[fp] === day) {
      already += 1;
      continue;
    }
    fresh.push(s);
  }

  return { fresh, already };
}

export async function markAlerted(setups: APlusSetup[]): Promise<void> {
  const store = await readStore();
  const day = todayKey();
  for (const s of setups) {
    store.alerted[fingerprint(s)] = day;
  }
  // prune old days
  for (const [k, v] of Object.entries(store.alerted)) {
    if (v !== day) delete store.alerted[k];
  }
  await writeStore(store);
}