// Le 微信智能体 du studio, branché sur un vrai compte WeChat (compte de test). Contrats : fils Agent Mail #81 et #177.
//
// Le message est la veille hebdomadaire du marché (ai/watch.ts) : règles qui changent, actualité du secteur,
// concurrents, Zhihu, cherchés sur les 7 derniers jours (Tavily actualités + recherche Zhihu).
//
//   GET    /api/wechat/status     → { ready, followers }   ready = clés présentes et WeChat joignable
//   POST   /api/wechat/send       { company, companyId?, market, marketName, product?, productZh?, name, tone, topics, day?, time? }
//                                 → { sent, failed: [{ openid, errcode }], engine, text, items }   (« 发送测试消息 » : tout de suite)
//   POST   /api/wechat/subscribe  même corps, avec day (0 = 周日, 1 = 周一 … 6) et time (« 08:00 »)
//                                 → { ok, next (ISO), nextLabel (« 周一 08:00 ») }   puis envoi automatique chaque semaine
//   GET    /api/wechat/subscribe  → { sub | null, next, nextLabel }
//   DELETE /api/wechat/subscribe  → { ok }
//   topics : "rules" 规则变化 · "news" 行业动态 · "competitors" 竞争对手 · "zhihu" 知乎热议 (toutes si absent)

import { Router } from "express";
import { followers, WechatError, wechatConfigured } from "../lib/wechat.js";
import { broadcast, loadWatch, nextSlot, settingsOf, slotLabel, subscribeWatch, unsubscribeWatch, weeklyReport } from "../lib/watch.js";

export const wechatRouter = Router();

wechatRouter.get("/status", async (_req, res) => {
  if (!wechatConfigured()) {
    res.json({ ready: false, followers: 0 });
    return;
  }
  try {
    res.json({ ready: true, followers: (await followers()).length });
  } catch (err) {
    console.warn(`wechat : statut impossible (${err instanceof Error ? err.message : err})`);
    res.json({ ready: false, followers: 0, error: err instanceof WechatError ? err.errcode : -1 });
  }
});

wechatRouter.post("/send", async (req, res) => {
  if (!wechatConfigured()) {
    res.status(503).json({ error: "WeChat non configuré (WECHAT_APP_ID / WECHAT_APP_SECRET absents du .env)" });
    return;
  }
  const s = settingsOf((req.body ?? {}) as Record<string, unknown>);
  // même abonnement : on ne renvoie pas ce qui est déjà parti
  const sub = await loadWatch();
  const seen = sub && sub.company === s.company && sub.market === s.market ? sub.seen : [];
  try {
    const { report, brief } = await weeklyReport(s, seen);
    const out = await broadcast(brief.text, brief.card);
    console.log(`wechat : 周报 de test (${brief.engine}, ${report.items.length} élément(s)) envoyé à ${out.sent} abonné(s)`);
    res.json({ sent: out.sent, failed: out.failed, engine: brief.engine, text: brief.text, items: report.items.length });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

wechatRouter.post("/subscribe", async (req, res) => {
  const sub = await subscribeWatch(settingsOf((req.body ?? {}) as Record<string, unknown>));
  console.log(`微信智能体 : 周报 ${slotLabel(sub)} (${sub.company} · ${sub.marketName} · ${sub.topics.join(",")})`);
  res.json({ ok: true, next: nextSlot(sub).toISOString(), nextLabel: slotLabel(sub) });
});

wechatRouter.get("/subscribe", async (_req, res) => {
  const sub = await loadWatch();
  res.json(sub ? { sub, next: nextSlot(sub).toISOString(), nextLabel: slotLabel(sub) } : { sub: null, next: null, nextLabel: null });
});

wechatRouter.delete("/subscribe", async (_req, res) => {
  await unsubscribeWatch();
  res.json({ ok: true });
});
