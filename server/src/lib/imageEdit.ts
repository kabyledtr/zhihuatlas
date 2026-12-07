// Retouche d'une image de pub (étape 3 de « 检查我的广告 », lib/adCheck.ts) : l'image d'ORIGINE + la consigne de
// retouche partent à un modèle d'édition d'images, qui garde le produit et change les textes et les détails signalés.
// Claude ne fabrique pas d'images : il faut un service en plus.
//
// Deux services possibles, clés dans .env (jamais commitées) ; aucune clé → retouche indisponible (503), le reste marche.
// 1. GPT (OpenAI, choix de Flo) : POST /v1/images/edits, l'image d'origine en data URL, réponse data[0].b64_json.
//      OPENAI_API_KEY       clé OpenAI (prioritaire si présente)
//      OPENAI_IMAGE_MODEL   défaut « gpt-image-2.5-sunburst » (gpt-image-1 est fermé depuis le 23 octobre 2026)
// 2. Qwen-Image-Edit (Alibaba Cloud 百炼 / DashScope) :
//      IMAGE_EDIT_API_KEY   clé DashScope
//      IMAGE_EDIT_MODEL     défaut « qwen-image-edit »
//      IMAGE_EDIT_BASE      défaut https://dashscope.aliyuncs.com/api/v1 (international : https://dashscope-intl.aliyuncs.com/api/v1)

const MAX_OUT = 12 * 1024 * 1024;
const TIMEOUT_MS = 120_000;

export const imageEditAvailable = () => !!(process.env.OPENAI_API_KEY || process.env.IMAGE_EDIT_API_KEY);

export class ImageEditError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** image d'origine (data URL) + consigne → nouvelle image (data URL PNG) */
export async function editImage(dataUrl: string, instruction: string): Promise<string> {
  if (process.env.OPENAI_API_KEY) return editWithGpt(dataUrl, instruction, process.env.OPENAI_API_KEY);
  const key = process.env.IMAGE_EDIT_API_KEY;
  if (!key) throw new ImageEditError("图片修改服务未开通", 503);
  const base = (process.env.IMAGE_EDIT_BASE || "https://dashscope.aliyuncs.com/api/v1").replace(/\/+$/, "");
  const model = process.env.IMAGE_EDIT_MODEL || "qwen-image-edit";
  const res = await fetch(`${base}/services/aigc/multimodal-generation/generation`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      input: { messages: [{ role: "user", content: [{ image: dataUrl }, { text: instruction.slice(0, 800) }] }] },
      parameters: { n: 1, watermark: false },
    }),
  });
  const body = (await res.json().catch(() => null)) as {
    output?: { choices?: { message?: { content?: { image?: string }[] } }[] };
    message?: string;
    code?: string;
  } | null;
  if (!res.ok) throw new ImageEditError(`service d'images : ${body?.code ?? res.status} ${body?.message ?? ""}`.trim(), 502);
  const url = body?.output?.choices?.[0]?.message?.content?.find((c) => typeof c.image === "string")?.image;
  if (!url) throw new ImageEditError("service d'images : pas d'image dans la réponse", 502);
  // on ne télécharge que depuis le stockage du service (https, *.aliyuncs.com)
  const u = new URL(url);
  if (u.protocol !== "https:" || !/\.aliyuncs\.com$/i.test(u.hostname)) throw new ImageEditError("service d'images : adresse d'image inattendue", 502);
  const img = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!img.ok) throw new ImageEditError("service d'images : téléchargement impossible", 502);
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length > MAX_OUT) throw new ImageEditError("service d'images : image trop grande", 502);
  const type = img.headers.get("content-type")?.split(";")[0] || "image/png";
  return `data:${/^image\//.test(type) ? type : "image/png"};base64,${buf.toString("base64")}`;
}

/** GPT (OpenAI) : l'image d'origine sert de base, la consigne dit quoi changer */
async function editWithGpt(dataUrl: string, instruction: string, key: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst",
      images: [{ image_url: dataUrl }],
      prompt: `${instruction.slice(0, 800)}

Keep the product itself exactly as in the original photo (shape, colors, logo, packaging, quantity). Change only what is listed above. Keep the original layout and style.`,
      n: 1,
      size: "auto",
      quality: "high",
      output_format: "png",
    }),
  });
  const body = (await res.json().catch(() => null)) as { data?: { b64_json?: string }[]; error?: { message?: string; code?: string } } | null;
  if (!res.ok) throw new ImageEditError(`OpenAI : ${body?.error?.code ?? res.status} ${body?.error?.message ?? ""}`.trim().slice(0, 300), res.status === 429 ? 429 : 502);
  const b64 = body?.data?.[0]?.b64_json;
  if (!b64) throw new ImageEditError("OpenAI : pas d'image dans la réponse", 502);
  if (b64.length > MAX_OUT * 1.4) throw new ImageEditError("OpenAI : image trop grande", 502);
  return `data:image/png;base64,${b64}`;
}
