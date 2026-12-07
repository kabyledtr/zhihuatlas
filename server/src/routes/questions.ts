import { randomUUID } from "node:crypto";
import { Router } from "express";
import type { NewQuestion, Question } from "../../../shared/types.js";
import { tagQuestion } from "../../../ai/tagger.js";

// Stockage en mémoire : tout est perdu au redémarrage du serveur.
const questions: Question[] = [];

export const questionsRouter = Router();

questionsRouter.get("/", (_req, res) => {
  res.json([...questions].reverse());
});

questionsRouter.post("/", (req, res) => {
  const { title, content } = (req.body ?? {}) as Partial<NewQuestion>;

  if (typeof title !== "string" || title.trim() === "") {
    res.status(400).json({ error: "title est obligatoire" });
    return;
  }
  if (content !== undefined && typeof content !== "string") {
    res.status(400).json({ error: "content doit être une chaîne" });
    return;
  }

  const input: NewQuestion = { title: title.trim(), content: content ?? "" };

  const question: Question = {
    id: randomUUID(),
    title: input.title,
    content: input.content ?? "",
    tags: tagQuestion(input),
    createdAt: new Date().toISOString(),
  };

  questions.push(question);
  res.status(201).json(question);
});
