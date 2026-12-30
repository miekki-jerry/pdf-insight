import { z } from 'zod'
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
      if (index < 0) return paragraph
      // Keep later numbered clauses even if the PDF gives them the same font.
      const tail = paragraph.slice(index)
      const next = tail.search(/\n\s*(?:§\s*\d+|\d+[.)]\s+|[A-Z]{3,}\s)/u)
      return paragraph.slice(0, index) + (next < 0 ? '' : tail.slice(next))
    })
    .join('\n\n')
    .trim()
}

// Weak signals, unfamiliar languages and scans stay with the model.
export function detectLanguage(pages: Page[]) {
  const words =
    pages
      .map((p) => p.text)
      .join(' ')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? []
  const markers = {
    pl: 'oraz jest się przez dla nie do na od przy że lub jako będzie dnia umowa strony',
    en: 'the and is are shall with from for this that under agreement parties of to',
    de: 'der die das und ist sind für von mit den dem bei oder auf wird vertrag',
  }
  const scores = Object.entries(markers)
    .map(([code, list]) => {
      const terms = new Set(list.split(' '))
      const hits = words.filter((w) => terms.has(w))
      const accents = code === 'pl' ? words.filter((w) => /[ąćęłńśźż]/u.test(w)).length : 0
      return {
        code,
        score: hits.length + Math.min(hits.length, accents),
        distinct: new Set(hits).size,
      }
    })
    .sort((a, b) => b.score - a.score)
  const [first, second] = scores
  return first.distinct >= 3 && first.score >= Math.max(5, words.length * 0.035, second.score * 1.5)
    ? first.code
    : undefined
}

export function split(pages: Page[], size = 48_000) {
  const chunks: (Page & { number: number })[][] = [[]]
  let used = 0
  for (const [index, { text, scan }] of pages.entries()) {
    for (let start = 0; start < Math.max(1, text.length); start += size) {
      const part = text.slice(start, start + size)
      if (used + part.length > size) {
        chunks.push([])
        used = 0
      }
      chunks.at(-1)?.push({ number: index + 1, text: part, scan: start === 0 ? scan : undefined })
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

// Keep explicit currency codes that may disappear when the model summarizes a price list.
export function includeQuotedAmounts(result: Findings, pages: Page[]) {
  const amounts = result.amounts.filter(({ context, value }) => {
    if (/\(\s*%/u.test(context) || /^liczba (?:osób|użytkowników|sztuk)/iu.test(context))
      return false
    const percent = context.match(/(\d+(?:[.,]\d+)?)\s*%/u)
    if (!percent) return true
    const rate = Number(percent[1].replace(',', '.'))
    return value !== rate && value !== rate / 100
  })
  const currencies = new Set(Intl.supportedValuesOf('currency'))
  const known = new Set(amounts.map((a) => a.currency + ' ' + a.value))
  const money =
    /(?<![\d.,-])(?<!\d )(\d{1,3}(?: \d{3}){1,4}|\d{1,15})([.,]\d{2})? +([A-Z]{3}|zł)(?!\p{L})/gu
  for (const { text } of pages) {
    for (const match of text.matchAll(money)) {
      const before =
        text
          .slice(Math.max(0, match.index - 65), match.index)
          .split('\n')
          .at(-1) ?? ''
      // Keep local-currency invoice totals without expanding every price-list line.
      if (match[3] === 'zł' && !/(do zapłaty|razem|suma|należność|łącznie)[: ]*$/iu.test(before))
        continue
      const currency = match[3] === 'zł' ? 'PLN' : match[3]
      const value = Number(match[1].replaceAll(' ', '') + (match[2] ?? '').replace(',', '.'))
      const key = currency + ' ' + value
      if (
        !currencies.has(currency) ||
        known.has(key) ||
        !Number.isSafeInteger(Math.round(value * 100))
      )
        continue
      const excerpt =
        match.index > 65 && before.length === 65 ? before.replace(/^\S+\s*/u, '… ') : before
      const context = (excerpt + match[0]).trim()
      amounts.push({ value, currency, context })
      known.add(key)
      if (known.size >= 200) return { ...result, amounts }
    }
  }
  return { ...result, amounts }
}

const isoDate = z.iso.date()
// A month in a Polish report (e.g. "maj 2025") does not imply the first day.
export function filterMonthlyDates(result: Findings, pages: Page[]) {
  if (result.document.language !== 'pl') return result
  const text = pages
    .map((p) => p.text)
    .join('\n')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
  const month = new Intl.DateTimeFormat('pl', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const full = new Intl.DateTimeFormat('pl', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const dates = result.dates.filter(({ date }) => {
    if (!date.endsWith('-01')) return true
    const time = new Date(date)
    if (!text.includes(month.format(time))) return true
    const [y, m] = date.split('-')
    return (
      text.includes(date) ||
      new RegExp('(?:^|[^0-9])0?' + full.format(time)).test(text) ||
      new RegExp('(?:^|[^0-9])0?1[./-]0?' + Number(m) + '[./-]' + y).test(text)
    )
  })
  // A rate's effective date may only be present in its description.
  for (const { context } of result.amounts) {
    for (const match of context.matchAll(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/gu)) {
      const date = match[3] + '-' + match[2].padStart(2, '0') + '-' + match[1].padStart(2, '0')
      if (isoDate.safeParse(date).success && !dates.some((d) => d.date === date))
        dates.push({ date, context })
    }
  }
  return { ...result, dates }
}
