// Le 商机助手 du parcours « 还没有生意？ » (fil Agent Mail #142) : côté serveur, la recherche Zhihu (le « port » donné à
// ai/scout.ts), l'abonnement gardé sur disque et les envois WeChat à la fréquence choisie.
//
// - 每天 : chaque jour à partir de 08:00 · 每周 : le lundi à partir de 08:00 (heures du serveur, comme l'écran du site)
// - 有新机会时 : on regarde Zhihu toutes les 6 h, on n'écrit que s'il y a une discussion jamais envoyée
// - les liens déjà envoyés (`seen`) ne reviennent jamais ; un abonnement à la fois (compte WeChat de test du hackathon)

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type ScoutFreq, type ScoutReport, type ZhihuPort, scoutMessage, scoutNiches } from "../../../ai/scout.js";
import { CostLedger, createContext, FileCache, toMicros } from "../../engine/sources/index.ts";
import { zhihuQuestionRecommend, zhihuSearch } from "../../engine/sources/providers/zhihu.ts";
import { followers, sendText, WechatError, wechatConfigured } from "./wechat.js";

const DATA = fileURLToPath(new URL("../../data/", import.meta.url));
const FILE = `${DATA}scout.json`;
const CACHE = `${DATA}engine-cache/sources`;
export const FREQS: ScoutFreq[] = ["每天", "每周", "有新机会时"];

export interface ScoutSub {
  interests: string[];
  about: string;
  freq: ScoutFreq;
  /** liens Zhihu déjà envoyés */
  seen: string[];
  /** dernier passage sur Zhihu et dernier message envoyé (ISO) */
  checkedAt: string | null;
  sentAt: string | null;
}

export interface WechatResult {
  sent: number;
  failed: number;
  /** pourquoi rien n'est parti (WeChat non configuré, aucun abonné…) */
  skipped?: string;
}

const clean = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** recherche Zhihu pour ai/scout.ts : quota et cache partagés avec le moteur (mêmes clés de cache) */
export function zhihuPort(): ZhihuPort {
  const ctx = createContext({ env: process.env, ledger: new CostLedger(toMicros(0.2)), cache: new FileCache(CACHE) });
  return {
    search: async (query) =>
      (await zhihuSearch(ctx, { query, count: 10 })).value.map((it) => ({
        title: clean(it.Title ?? "").replace(/\s*-\s*知乎$/, ""),
        url: it.Url ?? null,
        text: clean(it.ContentText ?? ""),
        votes: it.VoteUpCount ?? 0,
        comments: it.CommentCount ?? 0,
        author: it.AuthorName ?? null,
        time: it.EditTime ?? null,
      })),
    openQuestions: async (query) =>
      (await zhihuQuestionRecommend(ctx, { query, count: 5 })).value
        .filter((q) => q.Title && q.Url)
        .map((q) => ({ title: clean(q.Title!), url: q.Url! })),
  };
}

export async function loadSub(): Promise<ScoutSub | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as ScoutSub;
  } catch {
    return null;
  }
}

async function saveSub(sub: ScoutSub) {
  await mkdir(dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(sub, null, 2));
}

/** le message à tous les abonnés du compte WeChat de test (20 au plus) */
async function broadcast(text: string): Promise<WechatResult> {
  if (!wechatConfigured()) return { sent: 0, failed: 0, skipped: "WeChat non configuré" };
  const ids = await followers();
  if (!ids.length) return { sent: 0, failed: 0, skipped: "aucun abonné" };
  const res = await Promise.all(
    ids.map((id) =>
      sendText(id, text).then(
        () => true,
        (err) => {
          console.warn(`商机助手 : envoi WeChat refusé (${err instanceof WechatError ? err.errcode : err})`);
          return false;
        },
      ),
    ),
  );
  const sent = res.filter(Boolean).length;
  return { sent, failed: ids.length - sent };
}

/** liens d'un rapport, pour ne pas les renvoyer la fois suivante */
const linksOf = (r: ScoutReport) =>
  r.opportunities.flatMap((o) => [...o.posts.map((p) => p.url), ...o.openQuestions.map((q) => q.url)]).filter((u): u is string => !!u);

let running: Promise<unknown> = Promise.resolve();
/** un passage à la fois (inscription et minuterie ne se marchent pas dessus) */
const serial = <T>(job: () => Promise<T>): Promise<T> => {
  const next = running.then(job, job);
  running = next.catch(() => {});
  return next;
};

/** inscription depuis le site : premier repérage tout de suite, message envoyé, abonnement gardé */
export function subscribe(input: { interests: string[]; about: string; freq: ScoutFreq }) {
  return serial(async () => {
    const old = await loadSub();
    // une inscription repart de zéro : la personne voit les meilleures discussions du moment, même déjà vues
    const seen: string[] = [];
    const report = await scoutNiches({ interests: input.interests, about: input.about, seen }, zhihuPort());
    const message = scoutMessage(report, input.freq);
    const wechat = await broadcast(message).catch((err): WechatResult => ({ sent: 0, failed: 0, skipped: err instanceof Error ? err.message : String(err) }));
    const now = new Date().toISOString();
    await saveSub({ ...input, seen: [...new Set([...seen, ...(report.sample ? [] : linksOf(report))])].slice(-500), checkedAt: now, sentAt: wechat.sent ? now : (old?.sentAt ?? null) });
    console.log(`商机助手 « ${input.interests.join("、") || input.about} » (${input.freq}) : ${report.opportunities.length} opportunité(s), ${report.queries} recherche(s), WeChat ${wechat.sent} envoyé(s)${wechat.skipped ? ` — ${wechat.skipped}` : ""}`);
    return { report, message, wechat };
  });
}

/** prochain passage dû ? (heures du serveur) */
function due(sub: ScoutSub, now: Date): boolean {
  const last = sub.checkedAt ? new Date(sub.checkedAt) : null;
  if (sub.freq === "有新机会时") return !last || now.getTime() - last.getTime() >= 6 * 3600_000;
  const slot = new Date(now);
  slot.setHours(8, 0, 0, 0);
  if (sub.freq === "每周") slot.setDate(slot.getDate() - ((slot.getDay() + 6) % 7)); // lundi de cette semaine
  return now >= slot && (!last || last < slot);
}

async function tick() {
  const sub = await loadSub();
  if (!sub || !due(sub, new Date())) return;
  await serial(async () => {
    const report = await scoutNiches({ interests: sub.interests, about: sub.about, seen: sub.seen }, zhihuPort());
    const now = new Date().toISOString();
    const fresh = !report.sample && report.opportunities.length > 0;
    // 有新机会时 : rien de neuf, rien d'envoyé ; 每天 / 每周 : le message part quand même (« rien de nouveau, je continue »)
    const wechat = fresh || sub.freq !== "有新机会时" ? await broadcast(scoutMessage(report, sub.freq)).catch(() => ({ sent: 0, failed: 0 })) : { sent: 0, failed: 0 };
    await saveSub({ ...sub, seen: [...new Set([...sub.seen, ...(fresh ? linksOf(report) : [])])].slice(-500), checkedAt: now, sentAt: wechat.sent ? now : sub.sentAt });
    console.log(`商机助手 (${sub.freq}) : ${report.opportunities.length} nouvelle(s) opportunité(s), WeChat ${wechat.sent} envoyé(s)`);
  });
}

/** minuterie du serveur : regarde toutes les 10 min si un passage est dû */
export function startScoutTimer() {
  const t = setInterval(() => tick().catch((err) => console.warn(`商机助手 : passage échoué (${err instanceof Error ? err.message : err})`)), 10 * 60_000);
  t.unref();
}
