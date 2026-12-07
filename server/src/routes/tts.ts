// Voix de Liu Kanshan : la phrase est dite par une voix neuronale de Microsoft Azure (晓晓, chinois
// de Chine continentale), beaucoup plus naturelle que celle du navigateur.
//
//   POST /api/tts  { text }  → audio/mpeg
//
// Il faut deux variables dans .env (jamais commité) : AZURE_SPEECH_KEY et AZURE_SPEECH_REGION
// (ex. eastasia). Sans elles, la route répond 503 et le site reprend la voix du navigateur.
// Chaque phrase n'est fabriquée qu'une fois : l'audio est gardé dans server/data/tts/.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Router } from "express";

export const ttsRouter = Router();

const DIR = fileURLToPath(new URL("../../data/tts/", import.meta.url));
const VOICE = "zh-CN-XiaoxiaoNeural";

const escXml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

ttsRouter.post("/", async (req, res) => {
  const text = String((req.body ?? {}).text ?? "").trim().slice(0, 600);
  if (!text) {
    res.status(400).json({ error: "texte vide" });
    return;
  }
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    res.status(503).json({ error: "voix Azure non configurée" });
    return;
  }

  const id = createHash("sha256").update(`${VOICE}|${text}`).digest("hex").slice(0, 32);
  const file = `${DIR}${id}.mp3`;
  try {
    const cached = await readFile(file);
    res.type("audio/mpeg").set("cache-control", "public, max-age=31536000, immutable").send(cached);
    return;
  } catch {
    // pas encore fabriquée
  }

  // ton chaleureux, un tout petit peu plus lent qu'une lecture normale
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="zh-CN">
  <voice name="${VOICE}"><mstts:express-as style="friendly"><prosody rate="-4%">${escXml(text)}</prosody></mstts:express-as></voice>
</speak>`;
  try {
    const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
        "User-Agent": "zhihu-hackathon",
      },
      body: ssml,
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      console.warn(`voix Azure : erreur ${r.status}`);
      res.status(502).json({ error: `voix Azure : erreur ${r.status}` });
      return;
    }
    const audio = Buffer.from(await r.arrayBuffer());
    // Azure répond parfois 200 avec un son vide (texte qu'il n'a pas su lire) : ne pas le garder, le site prend
    // alors la voix du navigateur pour cette phrase
    if (audio.length < 500) {
      console.warn(`voix Azure : son vide (${audio.length} octets)`);
      res.status(502).json({ error: "voix Azure : son vide" });
      return;
    }
    await mkdir(DIR, { recursive: true });
    await writeFile(file, audio).catch(() => undefined);
    res.type("audio/mpeg").set("cache-control", "public, max-age=31536000, immutable").send(audio);
  } catch (err) {
    console.warn("voix Azure injoignable", err instanceof Error ? err.message : err);
    res.status(502).json({ error: "voix Azure injoignable" });
  }
});

/** la voix est-elle configurée ? (le site choisit entre Azure et la voix du navigateur) */
ttsRouter.get("/status", (_req, res) => {
  res.json({ ready: Boolean(process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION), voice: VOICE });
});
