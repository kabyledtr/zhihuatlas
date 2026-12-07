import type { NewQuestion, Question } from '../../shared/types'

export type { NewQuestion, Question }

async function errorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown }
    if (typeof data.error === 'string' && data.error) return data.error
  } catch {
    // Corps vide ou pas en JSON : on garde le message générique.
  }
  return `Erreur ${res.status}`
}

export async function listQuestions(): Promise<Question[]> {
  const res = await fetch('/api/questions')
  if (!res.ok) throw new Error(await errorMessage(res))
  return (await res.json()) as Question[]
}

export async function createQuestion(input: NewQuestion): Promise<Question> {
  const res = await fetch('/api/questions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!res.ok) throw new Error(await errorMessage(res))
  return (await res.json()) as Question
}
