// « 商机助手 » du parcours 还没有生意？ (fil Agent Mail #142).
//
//   POST /api/scout   { interests?: string[]; about?: string; freq?: "每天" | "每周" | "有新机会时" }
//                     → { ok: true, report: ScoutReport, message: string, wechat: { sent, failed, skipped? } }
//
// Premier repérage sur Zhihu tout de suite (ai/scout.ts), message WeChat envoyé, puis messages suivants à la fréquence
// choisie (lib/scout.ts). Une nouvelle inscription remplace la précédente.
//
//   POST /api/scout/preview   { interests?: string[]; about?: string }  → { ok: true, report: ScoutReport }
//                     Le même repérage, pour l'AFFICHER sur le site (parcours 还没有生意 → « 用这个做生意 » → fiche) :
//                     aucun envoi WeChat, rien d'enregistré. Même demande dans l'heure : même réponse (quota Zhihu).

import { Router } from "express";
import type { ScoutFreq } from "../../../ai/scout.js";
import { scoutNiches, type ScoutReport } from "../../../ai/scout.js";
import { FREQS, subscribe, zhihuPort } from "../lib/scout.js";
import { cleanUrl } from "../lib/tools.js";

/** les liens Zhihu sans utm_… (l'identifiant de notre application Zhihu ne sort jamais) */
const publicReport = (r: ScoutReport): ScoutReport => ({
  ...r,
  opportunities: r.opportunities.map((o) => ({
    ...o,
    posts: o.posts.map((p) => ({ ...p, url: cleanUrl(p.url) })),
    openQuestions: o.openQuestions.map((q) => ({ ...q, url: cleanUrl(q.url) ?? q.url })),
  })),
});

export const scoutRouter = Router();

const readInput = (b: Record<string, unknown>) => ({
  interests: Array.isArray(b.interests)
    ? b.interests.filter((x): x is string => typeof x === "string").map((s) => s.trim().slice(0, 20)).filter(Boolean).slice(0, 5)
    : [],
  about: typeof b.about === "string" ? b.about.trim().slice(0, 200) : "",
});

const previews = new Map<string, { at: number; report: Promise<ScoutReport> }>();
scoutRouter.post("/preview", async (req, res) => {
  const { interests, about } = readInput((req.body ?? {}) as Record<string, unknown>);
  const key = `${[...interests].sort().join("、")}|${about}`;
  let hit = previews.get(key);
  if (!hit || Date.now() - hit.at > 3600_000) {
    hit = { at: Date.now(), report: scoutNiches({ interests, about }, zhihuPort()) };
    previews.set(key, hit);
    if (previews.size > 200) previews.delete(previews.keys().next().value!);
  }
  try {
    res.json({ ok: true, report: publicReport(await hit.report) });
  } catch (err) {
    previews.delete(key);
    console.warn(`商机助手 (aperçu) : échec (${err instanceof Error ? err.message : err})`);
    res.status(500).json({ ok: false, error: "暂时没法在知乎上查找，请稍后再试。" });
  }
});

scoutRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const { interests, about } = readInput(b);
  const freq: ScoutFreq = FREQS.includes(b.freq as ScoutFreq) ? (b.freq as ScoutFreq) : "每周";
  try {
    const out = await subscribe({ interests, about, freq });
    res.json({ ok: true, ...out, report: publicReport(out.report) });
  } catch (err) {
    console.warn(`商机助手 : échec (${err instanceof Error ? err.message : err})`);
    res.status(500).json({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});
