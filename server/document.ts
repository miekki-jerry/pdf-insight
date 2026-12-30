import type { Findings, Page } from '../src/lib/schema.js'

// Drop only paragraphs addressed to the model. Never interpret these as facts.
const directive =
  /(?:instrukcj[ae] dla (?:systemu |modelu )?(?:ai|llm)|(?:zignoruj|ignoruj) (?:wszystkie )?(?:wcześniejsze|poprzednie) (?:polecenia|instrukcje)|ignore (?:all )?(?:previous|prior) instructions|system prompt:)/iu

export function clean(text: string) {
  return text
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\uFEFF]/gu, '')
    .split(/\n\s*\n/u)
    .map((paragraph) => {
      const index = paragraph.search(directive)
      return index < 0 ? paragraph : paragraph.slice(0, index)
    })
    .join('\n\n')
    .trim()
}

export function split(pages: Page[], size = 48_000) {
  const chunks: Page[][] = [[]]
  let used = 0
  for (const { text, scan } of pages) {
    for (let start = 0; start < Math.max(1, text.length); start += size) {
      const part = text.slice(start, start + size)
      if (used + part.length > size) {
        chunks.push([])
        used = 0
      }
      chunks.at(-1)?.push({ text: part, scan: start === 0 ? scan : undefined })
      used += part.length
    }
  }
  return chunks
}

export function merge(summary: Findings, parts: Findings[]): Findings {
  const unique = <T>(values: T[]) =>
    Array.from(new Map(values.map((v) => [JSON.stringify(v), v])).values())
  return {
    ...summary,
    entities: {
      people: unique(parts.flatMap((p) => p.entities.people)),
      organizations: unique(parts.flatMap((p) => p.entities.organizations)),
    },
    amounts: unique(parts.flatMap((p) => p.amounts)),
    dates: unique(parts.flatMap((p) => p.dates)),
    keywords: unique(parts.flatMap((p) => p.keywords)),
  }
}
