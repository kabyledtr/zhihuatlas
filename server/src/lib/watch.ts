// La veille hebdomadaire du 微信智能体 (ai/watch.ts, fil Agent Mail #177) côté serveur : le « port » de recherche
// (Tavily actualités des 7 derniers jours + recherche Zhihu), l'abonnement gardé sur disque et l'envoi WeChat une
// fois par semaine, au jour et à l'heure choisis dans le studio (heures du serveur).
// Un abonnement à la fois (compte WeChat de test du hackathon) ; les liens déjà envoyés (`seen`) ne reviennent pas.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildWeeklyBrief, type WatchInput, type WatchPort, type WatchTopic, weeklyWatch } from "../../../ai/watch.js";
import type { WechatTone } from "../../../ai/wechat.js";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { tavilyNews } from "../../engine/sources/providers/tavily.ts";
import { zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import { companyBrief } from "./companyBrief.js";
import { getCompany } from "./companies.js";
import { followers, sendTemplate, sendText, WechatError, wechatConfigured } from "./wechat.js";

const DATA = fileURLToPath(new URL("../../data/", import.meta.url));
const FILE = `${DATA}watch.json`;
const CACHE = `${DATA}engine-cache/sources`;

export const TOPICS: WatchTopic[] = ["rules", "news", "competitors", "zhihu"];
export const TONES: WechatTone[] = ["pro", "friendly", "fun"];
const DAY_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** ce que le studio envoie (POST /api/wechat/subscribe et /send) */
export interface WatchSettings {
  company: string;
  companyId: string | null;
  market: string;
  marketName: string;
  /** produit en anglais (actualité étrangère) et en chinois ; sinon tirés de la fiche entreprise */
  product: string | null;
  productZh: string | null;
  name: string;
  tone: WechatTone;
  topics: WatchTopic[];
  /** 0 = dimanche, 1 = lundi… */
  day: number;
  /** « 08:00 » */
  time: string;
}

export interface WatchSub extends WatchSettings {
  seen: string[];
  sentAt: string | null;
  createdAt: string;
}

/* ---------- lecture du corps envoyé par le site ---------- */

const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback);

export function settingsOf(b: Record<string, unknown>): WatchSettings {
  const marketName = str(b.marketName, 20, "目标市场");
  const day = Number(b.day);
  const time = str(b.time, 5, "08:00");
  return {
    company: str(b.company, 80, "你的品牌"),
    companyId: str(b.companyId ?? b.analysisId, 60) || null,
    market: /^[a-z]{2}$/.test(String(b.market)) ? String(b.market) : "us",
    marketName,
    product: str(b.product, 80) || null,
    productZh: str(b.productZh, 40) || null,
    name: str(b.name, 30, `${marketName}市场助手`),
    tone: TONES.includes(b.tone as WechatTone) ? (b.tone as WechatTone) : "friendly",
    topics: Array.isArray(b.topics) ? TOPICS.filter((t) => (b.topics as unknown[]).includes(t)) : TOPICS,
    day: Number.isInteger(day) && day >= 0 && day <= 6 ? day : 1,
    time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "08:00",
  };
}

/* ---------- horaire ---------- */

/** prochain envoi après `from` */
export function nextSlot(s: Pick<WatchSettings, "day" | "time">, from = new Date()): Date {
  const [h, m] = s.time.split(":").map(Number);
  const d = new Date(from);
  d.setHours(h!, m!, 0, 0);
  d.setDate(d.getDate() + ((s.day - d.getDay() + 7) % 7));
  if (d <= from) d.setDate(d.getDate() + 7);
  return d;
}

/** dernier créneau passé (ou maintenant) */
function lastSlot(s: Pick<WatchSettings, "day" | "time">, now: Date): Date {
  const next = nextSlot(s, now);
  next.setDate(next.getDate() - 7);
  return next;
}

export const slotLabel = (s: Pick<WatchSettings, "day" | "time">) => `${DAY_ZH[s.day]} ${s.time}`;

/* ---------- abonnement sur disque ---------- */

export async function loadWatch(): Promise<WatchSub | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as WatchSub;
  } catch {
    return null;
  }
}

async function saveWatch(sub: WatchSub | null) {
  await mkdir(dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(sub, null, 2));
}

export async function subscribeWatch(s: WatchSettings): Promise<WatchSub> {
  const old = await loadWatch();
  // même entreprise et même marché : on garde les liens déjà envoyés
  const same = old && old.company === s.company && old.market === s.market;
  const sub: WatchSub = { ...s, seen: same ? old.seen : [], sentAt: same ? old.sentAt : null, createdAt: same ? old.createdAt : new Date().toISOString() };
  await saveWatch(sub);
  return sub;
}

export const unsubscribeWatch = () => saveWatch(null);

/* ---------- le rapport ---------- */

function port(): WatchPort | null {
  const ctx = createContext({ env: process.env, ledger: new CostLedger(toMicros(0.15)), cache: new FileCache(CACHE) });
  const zhihu = process.env.ZHIHU_ACCESS_SECRET
    ? async (q: string) =>
        (await zhihuSearch(ctx, { query: q, count: 8 })).value.map((i) => ({
          title: (i.Title ?? "").replace(/<[^>]+>/g, "").replace(/\s*-\s*知乎$/, ""),
          url: i.Url ?? "",
          content: (i.ContentText ?? "").slice(0, 600),
          date: i.EditTime ? new Date(Number(i.EditTime) * (Number(i.EditTime) < 1e12 ? 1000 : 1)).toISOString() : null,
          source: "知乎",
        }))
    : undefined;
  if (!process.env.TAVILY_API_KEY) return zhihu ? { web: async () => [], zhihu } : null;
  return {
    web: async (q, { days }) =>
      (await tavilyNews(ctx, { query: q, days, maxResults: 6 })).value.map((r) => ({
        title: r.title,
        url: r.url,
        content: r.content,
        date: r.published_date ?? null,
        source: null,
      })),
    zhihu,
  };
}

/** produit (EN / ZH) et concurrents : ceux du site, sinon la fiche entreprise */
async function inputOf(s: WatchSettings, seen: string[]): Promise<WatchInput> {
  const p = s.companyId ? await getCompany(s.companyId).catch(() => null) : null;
  const brief = p ? companyBrief(p, s.company) : null;
  const productZh = s.productZh ?? brief?.product ?? undefined;
  return {
    company: brief?.name ?? s.company,
    market: s.market,
    marketName: s.marketName,
    product: s.product ?? productZh ?? s.company,
    productZh,
    competitors: (p?.positioning?.competitors ?? []).slice(0, 2),
    topics: s.topics.length ? s.topics : TOPICS,
    agentName: s.name,
    tone: s.tone,
    nextSend: slotLabel(s),
    seen,
  };
}

export async function weeklyReport(s: WatchSettings, seen: string[] = []) {
  const input = await inputOf(s, seen);
  const report = await weeklyWatch(input, port());
  const brief = await buildWeeklyBrief(input, report);
  return { report, brief };
}

/**
 * le message à tous les abonnés du compte WeChat de test. D'abord le texte complet (message libre, le plus lisible) ;
 * si WeChat le refuse parce que l'abonné n'a rien fait depuis 48 h (45015), la version courte `card` part en
 * message modèle, qui n'a pas cette limite, à condition que WECHAT_TEMPLATE_ID soit dans .env (fil Agent Mail #177).
 */
export async function broadcast(text: string, card?: Record<string, string>) {
  if (!wechatConfigured()) return { sent: 0, failed: [] as { openid: string; errcode: number }[], skipped: "WeChat non configuré" };
  const template = process.env.WECHAT_TEMPLATE_ID?.trim();
  const ids = await followers();
  const res = await Promise.all(
    ids.map((openid) =>
      sendText(openid, text)
        .catch((err) => {
          if (card && template && err instanceof WechatError && err.errcode === 45015) return sendTemplate(openid, template, card);
          throw err;
        })
        .then(
          () => null,
          (err) => ({ openid, errcode: err instanceof WechatError ? err.errcode : -1 }),
        ),
    ),
  );
  const failed = res.filter((r): r is { openid: string; errcode: number } => r !== null);
  return { sent: ids.length - failed.length, failed, skipped: ids.length ? undefined : "aucun abonné" };
}

/* ---------- minuterie ---------- */

let busy = false;

async function tick() {
  const sub = await loadWatch();
  if (!sub || busy) return;
  const now = new Date();
  const slot = lastSlot(sub, now);
  // dû : le créneau de la semaine est passé et rien n'est parti depuis (2 h de marge : pas d'envoi tardif au réveil)
  if ((sub.sentAt && new Date(sub.sentAt) >= slot) || now.getTime() - slot.getTime() > 2 * 3600_000) return;
  busy = true;
  try {
    const { brief } = await weeklyReport(sub, sub.seen);
    const out = await broadcast(brief.text, brief.card);
    // marqué envoyé même si WeChat refuse (règle des 48 h…) : on ne réessaie pas toutes les 10 min
    await saveWatch({ ...sub, seen: [...new Set([...sub.seen, ...brief.links])].slice(-500), sentAt: now.toISOString() });
    console.log(`微信智能体 周报 (${brief.engine}) : ${out.sent} envoyé(s), ${out.failed.length} refusé(s)${out.skipped ? ` — ${out.skipped}` : ""}`);
  } finally {
    busy = false;
  }
}

/** regarde toutes les 5 min si l'envoi de la semaine est dû */
export function startWatchTimer() {
  const t = setInterval(() => tick().catch((err) => console.warn(`微信智能体 周报 : échec (${err instanceof Error ? err.message : err})`)), 5 * 60_000);
  t.unref();
}
