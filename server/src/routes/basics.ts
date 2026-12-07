// « 生意入门课 » (parcours 还没有生意？, fil Agent Mail #142).
//
//   POST /api/basics   { interests?: string[]; about?: string }  → { lesson: Lesson }
//
// 503 si le cours n'a pas pu être écrit : le site garde alors son cours écrit à la main (web/src/ideas-data.ts BASICS).

import { Router } from "express";
import { basicsLesson, nicheOf } from "../lib/basics.js";

export const basicsRouter = Router();

basicsRouter.post("/", async (req, res) => {
  const b = (req.body ?? {}) as Record<string, unknown>;
  const input = {
    interests: Array.isArray(b.interests) ? b.interests.filter((x): x is string => typeof x === "string") : undefined,
    about: typeof b.about === "string" ? b.about : undefined,
  };
  const t = Date.now();
  try {
    const lesson = await basicsLesson(input);
    console.log(`生意入门课 « ${nicheOf(input) || "général"} » : ${((Date.now() - t) / 1000).toFixed(1)} s`);
    res.json({ lesson });
  } catch (err) {
    console.warn(`生意入门课 : échec (${err instanceof Error ? err.message : err})`);
    res.status(503).json({ error: err instanceof Error ? err.message : String(err) });
  }
});
