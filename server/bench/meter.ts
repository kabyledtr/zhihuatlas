// Banc d'essai : le compteur de dépenses Claude. Un petit relais entre le serveur du banc et api.anthropic.com :
// chaque appel passe par lui, il lit la consommation réelle renvoyée par Claude (jetons d'entrée, de sortie, cache,
// recherches web) et la convertit en dollars au tarif public. Au-delà du plafond, il refuse l'appel (erreur 400,
// jamais retentée) : le banc ne peut pas dépasser le budget, même en cas de bug.
//
//   METER_CAP_USD=4 node node_modules/tsx/dist/cli.mjs server/bench/meter.ts
//   puis le serveur du banc avec ANTHROPIC_BASE_URL=http://127.0.0.1:8790
//   GET http://127.0.0.1:8790/__meter → { usd, calls, byModel, capUsd }
// Journal : server/bench/results/meter.json (réécrit après chaque appel).

import { createServer, type IncomingHttpHeaders } from "node:http";
import { request } from "node:https";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.METER_PORT) || 8790;
const CAP = Number(process.env.METER_CAP_USD) || 4;
const LOG = fileURLToPath(new URL("./results/meter.json", import.meta.url));

/** tarifs publics ($ par million de jetons) ; écriture en cache : ×1,25 (5 min) ou ×2 (1 h) du prix d'entrée */
const PRICE: Record<string, { in: number; out: number; read: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2 },
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, read: 0.01 },
};
const WEB_SEARCH = 0.01; // 10 $ les 1 000 recherches

interface Usage {
  input_tokens?: number;
  output_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
  server_tool_use?: { web_search_requests?: number };
}

const state = { capUsd: CAP, usd: 0, calls: 0, refused: 0, byModel: {} as Record<string, { calls: number; usd: number; in: number; out: number; cacheRead: number }> };
const save = () => writeFileSync(LOG, JSON.stringify(state, null, 1));

function costOf(model: string, u: Usage): number {
  // un modèle inconnu est compté au prix le plus cher (prudence)
  const p = PRICE[model] ?? PRICE[Object.keys(PRICE).find((k) => model.startsWith(k)) ?? ""] ?? PRICE["claude-opus-5-5"]!;
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const w5m = u.cache_creation?.ephemeral_5m_input_tokens ?? Math.max(0, (u.cache_creation_input_tokens ?? 0) - w1h);
  const tokens =
    (u.input_tokens ?? 0) * p.in + (u.output_tokens ?? 0) * p.out + (u.cache_read_input_tokens ?? 0) * p.read + w5m * p.in * 1.25 + w1h * p.in * 2;
  return tokens / 1_000_000 + (u.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH;
}

/** fusionne les compteurs vus dans un flux (message_start puis message_delta, cumulatifs) : on garde le plus grand */
function merge(a: Usage, b: Usage | undefined): Usage {
  if (!b) return a;
  const max = (x?: number, y?: number) => Math.max(x ?? 0, y ?? 0);
  return {
    input_tokens: max(a.input_tokens, b.input_tokens),
    output_tokens: max(a.output_tokens, b.output_tokens),
    cache_read_input_tokens: max(a.cache_read_input_tokens, b.cache_read_input_tokens),
    cache_creation_input_tokens: max(a.cache_creation_input_tokens, b.cache_creation_input_tokens),
    cache_creation: {
      ephemeral_5m_input_tokens: max(a.cache_creation?.ephemeral_5m_input_tokens, b.cache_creation?.ephemeral_5m_input_tokens),
      ephemeral_1h_input_tokens: max(a.cache_creation?.ephemeral_1h_input_tokens, b.cache_creation?.ephemeral_1h_input_tokens),
    },
    server_tool_use: { web_search_requests: max(a.server_tool_use?.web_search_requests, b.server_tool_use?.web_search_requests) },
  };
}

function usageOf(body: string, stream: boolean): Usage {
  let u: Usage = {};
  if (!stream) {
    try {
      return (JSON.parse(body) as { usage?: Usage }).usage ?? {};
    } catch {
      return u;
    }
  }
  for (const line of body.split("\n")) {
    if (!line.startsWith("data:")) continue;
    try {
      const ev = JSON.parse(line.slice(5)) as { type?: string; message?: { usage?: Usage }; usage?: Usage };
      u = merge(u, ev.message?.usage);
      u = merge(u, ev.usage);
    } catch {
      // ligne incomplète : ignorée
    }
  }
  return u;
}

createServer((req, res) => {
  if (req.url === "/__meter") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(state));
    return;
  }
  const chunks: Buffer[] = [];
  req.on("data", (c: Buffer) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    let model = "?";
    try {
      model = (JSON.parse(body.toString("utf8")) as { model?: string }).model ?? "?";
    } catch {
      // pas du JSON (rare) : modèle inconnu
    }
    const billable = req.method === "POST" && /\/v1\/messages(\?|$)/.test(req.url ?? "");
    if (billable && state.usd >= CAP) {
      state.refused++;
      save();
      console.log(`REFUSÉ (plafond ${CAP} $ atteint) ${model}`);
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: `bench budget reached (${CAP} USD)` } }));
      return;
    }
    const headers: IncomingHttpHeaders = { ...req.headers, host: "api.anthropic.com", "accept-encoding": "identity" };
    delete headers["content-length"];
    const up = request(
      { host: "api.anthropic.com", port: 443, method: req.method, path: req.url, headers: { ...headers, "content-length": String(body.length) } },
      (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        const stream = String(r.headers["content-type"] ?? "").includes("event-stream");
        const seen: Buffer[] = [];
        r.on("data", (c: Buffer) => {
          seen.push(c);
          res.write(c);
        });
        r.on("end", () => {
          res.end();
          if (!billable) return;
          const u = usageOf(Buffer.concat(seen).toString("utf8"), stream);
          const usd = costOf(model, u);
          state.usd += usd;
          state.calls++;
          const m = (state.byModel[model] ??= { calls: 0, usd: 0, in: 0, out: 0, cacheRead: 0 });
          m.calls++;
          m.usd += usd;
          m.in += u.input_tokens ?? 0;
          m.out += u.output_tokens ?? 0;
          m.cacheRead += u.cache_read_input_tokens ?? 0;
          save();
          console.log(`${new Date().toISOString().slice(11, 19)} ${model.padEnd(18)} ${r.statusCode} in ${u.input_tokens ?? 0} out ${u.output_tokens ?? 0} → ${usd.toFixed(4)} $ (total ${state.usd.toFixed(3)} $)`);
        });
      },
    );
    up.on("error", (err) => {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: `meter: ${err.message}` } }));
    });
    up.end(body);
  });
}).listen(PORT, "127.0.0.1", () => {
  save();
  console.log(`compteur Claude sur http://127.0.0.1:${PORT}, plafond ${CAP} $`);
});
