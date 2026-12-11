import type { Client } from "@libsql/client";

// Usage limits that protect a shared, limited fal credit. Everything is a sum over the
// request_log table, so it works the same on a local file and on hosted libSQL.

export interface LimitConfig {
  /** Master switch: when true no generation is accepted at all. */
  disabled: boolean;
  sessionPerMinute: number;
  sessionDailyRequests: number;
  sessionDailyUploads: number;
  /** Voice translations per browser per day (each one calls the speech service). */
  sessionDailyVoice: number;
  sessionDailyUsd: number;
  globalDailyUsd: number;
}

export type RequestKind = "chat" | "answer" | "upload" | "voice";

export function limitConfig(env: Record<string, string | undefined> = process.env): LimitConfig {
  const num = (v: string | undefined, d: number) => {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : d;
  };
  return {
    disabled: env.GENERATION_DISABLED === "1",
    sessionPerMinute: num(env.LIMIT_SESSION_PER_MINUTE, 8),
    sessionDailyRequests: num(env.LIMIT_SESSION_DAILY_REQUESTS, 40),
    sessionDailyUploads: num(env.LIMIT_SESSION_DAILY_UPLOADS, 30),
    sessionDailyVoice: num(env.LIMIT_SESSION_DAILY_VOICE, 40),
    sessionDailyUsd: num(env.LIMIT_SESSION_DAILY_USD, 0.6),
    globalDailyUsd: num(env.LIMIT_GLOBAL_DAILY_USD, 5),
  };
}

export type Decision =
  | { ok: true; logId: number }
  | {
      ok: false;
      reason: "disabled" | "rate" | "daily_requests" | "daily_uploads" | "daily_voice" | "daily_budget" | "global_budget";
      message: string;
      retryAfterSec: number;
    };

const DAY_MS = 24 * 60 * 60 * 1000;
export const dayStart = (now: number): number => Math.floor(now / DAY_MS) * DAY_MS;

async function sums(c: Pick<Client, "execute">, sessionId: string, now: number) {
  const day = dayStart(now);
  const minute = await c.execute({
    sql: "SELECT COUNT(*) AS n FROM request_log WHERE session_id = ? AND ts >= ?",
    args: [sessionId, now - 60_000],
  });
  const mine = await c.execute({
    sql: `SELECT
            COALESCE(SUM(CASE WHEN kind = 'chat' THEN 1 ELSE 0 END), 0) AS chats,
            COALESCE(SUM(CASE WHEN kind = 'upload' THEN 1 ELSE 0 END), 0) AS uploads,
            COALESCE(SUM(CASE WHEN kind = 'voice' THEN 1 ELSE 0 END), 0) AS voices,
            COALESCE(SUM(usd), 0) AS usd
          FROM request_log WHERE session_id = ? AND ts >= ?`,
    args: [sessionId, day],
  });
  const all = await c.execute({
    sql: "SELECT COALESCE(SUM(usd), 0) AS usd FROM request_log WHERE ts >= ?",
    args: [day],
  });
  return {
    perMinute: Number(minute.rows[0].n),
    chats: Number(mine.rows[0].chats),
    uploads: Number(mine.rows[0].uploads),
    voices: Number(mine.rows[0].voices),
    sessionUsd: Number(mine.rows[0].usd),
    globalUsd: Number(all.rows[0].usd),
    day,
  };
}

// The libSQL client holds one connection and throws (rather than waits) if a second
// transaction starts while one is open, so checks run one at a time per client. Across
// separate server instances, the database's own write lock does the same job.
const queues = new WeakMap<object, Promise<unknown>>();
function oneAtATime<T>(key: object, job: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(job, job);
  queues.set(key, next.catch(() => {}));
  return next;
}

/**
 * Checks every limit and, if all pass, records the request in the same transaction, so two
 * requests arriving together cannot both squeeze under the cap.
 */
export function reserve(
  c: Client,
  cfg: LimitConfig,
  sessionId: string,
  kind: RequestKind,
  usd: number,
  now: number = Date.now(),
): Promise<Decision> {
  return oneAtATime(c, () => reserveNow(c, cfg, sessionId, kind, usd, now));
}

async function reserveNow(
  c: Client,
  cfg: LimitConfig,
  sessionId: string,
  kind: RequestKind,
  usd: number,
  now: number,
): Promise<Decision> {
  if (cfg.disabled) {
    return {
      ok: false,
      reason: "disabled",
      message: "Generation is switched off right now. Please try again later.",
      retryAfterSec: 3600,
    };
  }

  const tx = await c.transaction("write");
  try {
    const s = await sums(tx, sessionId, now);
    const untilTomorrow = Math.max(1, Math.ceil((s.day + DAY_MS - now) / 1000));
    const deny = async (d: Extract<Decision, { ok: false }>): Promise<Decision> => {
      await tx.rollback();
      return d;
    };

    if (s.perMinute >= cfg.sessionPerMinute) {
      return deny({
        ok: false,
        reason: "rate",
        message: "That is a lot of requests at once. Wait a few seconds and try again.",
        retryAfterSec: 15,
      });
    }
    if (kind === "chat" && s.chats >= cfg.sessionDailyRequests) {
      return deny({
        ok: false,
        reason: "daily_requests",
        message: `You have reached today's limit of ${cfg.sessionDailyRequests} requests. It resets at midnight UTC.`,
        retryAfterSec: untilTomorrow,
      });
    }
    if (kind === "upload" && s.uploads >= cfg.sessionDailyUploads) {
      return deny({
        ok: false,
        reason: "daily_uploads",
        message: `You have reached today's limit of ${cfg.sessionDailyUploads} uploads.`,
        retryAfterSec: untilTomorrow,
      });
    }
    if (kind === "voice" && s.voices >= cfg.sessionDailyVoice) {
      return deny({
        ok: false,
        reason: "daily_voice",
        message: `You have reached today's limit of ${cfg.sessionDailyVoice} voice translations.`,
        retryAfterSec: untilTomorrow,
      });
    }
    if (usd > 0 && s.sessionUsd + usd > cfg.sessionDailyUsd) {
      return deny({
        ok: false,
        reason: "daily_budget",
        message: "You have used today's generation budget for this browser. It resets at midnight UTC.",
        retryAfterSec: untilTomorrow,
      });
    }
    if (usd > 0 && s.globalUsd + usd > cfg.globalDailyUsd) {
      return deny({
        ok: false,
        reason: "global_budget",
        message: "The shared generation budget for today is used up. Please try again tomorrow.",
        retryAfterSec: untilTomorrow,
      });
    }

    const res = await tx.execute({
      sql: "INSERT INTO request_log (session_id, kind, usd, ts) VALUES (?, ?, ?, ?)",
      args: [sessionId, kind, usd, now],
    });
    await tx.commit();
    return { ok: true, logId: Number(res.lastInsertRowid) };
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  }
}

export interface UsageView {
  /** The visitor's whole daily budget, so the page can draw what is left as a true ratio. */
  usdLimit: number;
  usdLeft: number;
  requestsLeft: number;
  disabled: boolean;
}

/** What this visitor has left today, for display. Never negative. */
export async function usageFor(
  c: Client,
  cfg: LimitConfig,
  sessionId: string,
  now: number = Date.now(),
): Promise<UsageView> {
  const s = await sums(c, sessionId, now);
  const usdLeft = Math.min(cfg.sessionDailyUsd - s.sessionUsd, cfg.globalDailyUsd - s.globalUsd);
  return {
    usdLimit: cfg.sessionDailyUsd,
    usdLeft: Math.max(0, Math.round(usdLeft * 1000) / 1000),
    requestsLeft: Math.max(0, cfg.sessionDailyRequests - s.chats),
    disabled: cfg.disabled,
  };
}
