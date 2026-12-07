import express, { Router } from "express";
import { isJury } from "../lib/access.js";
import { addProducts, cleanUpdate, companyCatalog, createCompany, getCompany, mediaPath, removeProduct, saveDocument, saveImage, updateCompany } from "../lib/companies.js";
import type { ProductItem } from "../../../shared/types.js";
import { productImage } from "../lib/catalog.js";

// La fiche entreprise (contrat : shared/types.ts → CompanyProfile).
// GET   /api/companies/:id  → la fiche complète, rangée en rubriques
// POST  /api/companies      → crée une fiche (parcours « pas de site »)
// PATCH /api/companies/:id  → modifie / valide la fiche

export const companiesRouter = Router();

// les photos et documents envoyés par la personne (parcours sans site)
companiesRouter.get("/media/:file", (req, res) => {
  const p = mediaPath(req.params.file);
  if (!p) {
    res.status(404).end();
    return;
  }
  res.setHeader("cache-control", "public, max-age=604800");
  res.setHeader("x-content-type-options", "nosniff");
  res.sendFile(p, (err) => err && !res.headersSent && res.status(404).end());
});

// une photo de produit : { dataUrl: "data:image/webp;base64,…" } → { url }
companiesRouter.post("/:id/images", async (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl : "";
  const url = await saveImage(req.params.id, dataUrl);
  if (!url) {
    res.status(400).json({ error: "image invalide ou fiche introuvable" });
    return;
  }
  res.json({ url });
});

// un document (le fichier lui-même, 15 Mo au plus) : ?name=…&type=…
companiesRouter.post("/:id/documents", express.raw({ type: () => true, limit: "15mb" }), async (req, res) => {
  const name = typeof req.query.name === "string" ? req.query.name : "";
  const type = typeof req.query.type === "string" ? req.query.type : "application/octet-stream";
  if (!name || !Buffer.isBuffer(req.body) || !req.body.length) {
    res.status(400).json({ error: "fichier manquant" });
    return;
  }
  const p = await saveDocument(req.params.id, name, type, req.body);
  if (!p) {
    res.status(404).json({ error: "fiche introuvable" });
    return;
  }
  res.json(p);
});

companiesRouter.get("/:id", async (req, res) => {
  const p = await getCompany(req.params.id);
  if (!p) {
    res.status(404).json({ error: "fiche introuvable" });
    return;
  }
  res.json(p);
});

companiesRouter.post("/", async (req, res) => {
  const change = cleanUpdate(req.body);
  if (!change.name) {
    res.status(400).json({ error: "name est obligatoire" });
    return;
  }
  res.status(201).json(await createCompany(change));
});

companiesRouter.patch("/:id", async (req, res) => {
  // on ne crée pas de fiche ici : il faut une analyse du site ou une fiche déjà créée
  const p = (await getCompany(req.params.id)) && (await updateCompany(req.params.id, cleanUpdate(req.body)));
  if (!p) {
    res.status(404).json({ error: "fiche introuvable" });
    return;
  }
  res.json(p);
});

// le catalogue complet du site (pour choisir les articles à analyser)
companiesRouter.get("/:id/catalog", async (req, res) => {
  try {
    const c = await companyCatalog(req.params.id);
    if (!c) {
      res.status(404).json({ error: "pas de site pour cette fiche" });
      return;
    }
    res.json(c);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "lecture du site impossible" });
  }
});

/** un article envoyé par le site, nettoyé */
const cleanItem = (x: Record<string, unknown>): ProductItem | null => {
  if (!x || typeof x.name !== "string" || !x.name.trim()) return null;
  const url = typeof x.url === "string" && /^https?:\/\//.test(x.url) ? x.url.slice(0, 500) : null;
  const image = typeof x.image === "string" && /^(https?:\/\/|\/api\/companies\/media\/)/.test(x.image) ? x.image.slice(0, 500) : null;
  return { name: x.name.trim().slice(0, 100), url, image, price: Number(x.price) > 0 ? Number(x.price) : null, currency: typeof x.currency === "string" ? x.currency.slice(0, 6) : null, ...(typeof x.note === "string" && x.note.trim() ? { note: x.note.trim().slice(0, 14000) } : {}) };
};

// la photo d'un article du site qui n'en a pas dans le catalogue (?u=<adresse de l'article>)
companiesRouter.get("/:id/product-image", async (req, res) => {
  const u = typeof req.query.u === "string" ? req.query.u : "";
  const p = await getCompany(req.params.id);
  if (!p?.identity.website || !u) {
    res.status(404).json({ image: null });
    return;
  }
  res.setHeader("cache-control", "public, max-age=86400");
  res.json({ image: await productImage(p.identity.website, u) });
});

// ajoute des articles à analyser en détail
companiesRouter.post("/:id/products", async (req, res) => {
  const raw = (req.body ?? {}) as { items?: unknown };
  const items = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]).map(cleanItem).filter((x): x is ProductItem => !!x) : [];
  if (!items.length) {
    res.status(400).json({ error: "items est obligatoire" });
    return;
  }
  // public (sans code jury) : fiches produit par Claude Haiku (lib/productDetail.ts)
  const p = await addProducts(req.params.id, items, !isJury(req));
  if (!p) {
    res.status(404).json({ error: "fiche introuvable" });
    return;
  }
  res.json(p);
});

// retire un article analysé (?url=… ou ?name=…)
companiesRouter.delete("/:id/products", async (req, res) => {
  const url = typeof req.query.url === "string" ? req.query.url : null;
  const name = typeof req.query.name === "string" ? req.query.name : null;
  const p = await removeProduct(req.params.id, url, name);
  if (!p) {
    res.status(404).json({ error: "fiche introuvable" });
    return;
  }
  res.json(p);
});
