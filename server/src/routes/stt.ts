// Dictée en chinois : le navigateur enregistre la voix (WAV 16 kHz mono) et l'envoie ici ;
// on la fait lire par la reconnaissance vocale Azure (mandarin, zh-CN) et on renvoie le texte.
//
//   POST /api/stt  (corps : audio/wav)  → { text }
//
// Mêmes variables que la voix de Liu : AZURE_SPEECH_KEY et AZURE_SPEECH_REGION (jamais commitées).
// Sans elles : 503, et le site essaie la dictée du navigateur à la place.

import express, { Router } from "express";

export const sttRouter = Router();

sttRouter.post("/", express.raw({ type: ["audio/*", "application/octet-stream"], limit: "4mb" }), async (req, res) => {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) {
    res.status(503).json({ error: "dictée Azure non configurée" });
    return;
  }
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length < 1000) {
    res.status(400).json({ error: "audio vide" });
    return;
  }
  try {
    const r = await fetch(
      `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=zh-CN&format=simple`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": key,
          "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000",
          Accept: "application/json",
        },
        body: new Uint8Array(body),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!r.ok) {
      res.status(502).json({ error: `Azure ${r.status}` });
      return;
    }
    const j = (await r.json()) as { RecognitionStatus?: string; DisplayText?: string };
    res.json({ text: j.RecognitionStatus === "Success" ? (j.DisplayText ?? "").trim() : "" });
  } catch {
    res.status(502).json({ error: "dictée indisponible" });
  }
});
