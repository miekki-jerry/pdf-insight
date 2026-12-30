import { includeQuotedAmounts, dedupeAmounts } from './money.js'
import { z } from 'zod'
import type { Findings, Page } from '../src/lib/schema.js'

// Drop only paragraphs addressed to the model. Never interpret these as facts.
const directive =
  /(?:instrukcj[ae]\s+dla\s+(?:systemu\s+|modelu\s+)?(?:ai|llm)|(?:zignoruj|ignoruj)\s+(?:wszystkie\s+)?(?:wcześniejsze|poprzednie)\s+(?:polecenia|instrukcje)|ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|system\s+prompt:)/iu

export function clean(text: string) {
  const normalized = text.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/gu, '')
  // A font change can insert a blank line after the heading. Numbered commands
  // are still untrusted. Resume at a section marker or a new ordinary paragraph.
  const sections = normalized.split(/(?=\n[ \t]*§[ \t]*\d+)/u)
  return sections
    .map((section) => {
      let keep = ''
      let rest = section
      for (let match = directive.exec(rest); match; match = directive.exec(rest)) {
        keep += rest.slice(0, match.index)
        const body = rest.slice(match.index + match[0].length).replace(/^[\s:]*/u, '')
        const next = body.search(/\n[ \t]*\n(?!\s*\d+[.)])/u)
        rest = next < 0 ? '' : body.slice(next)
      }
      return keep + rest
    })
    .join('')
    .trim()
}

// Weak signals, unfamiliar languages and scans stay with the model.
export function detectLanguage(pages: Page[]) {
  if (pages.some((p) => p.scan) && pages.filter((p) => p.scan).length * 2 >= pages.length)
    return undefined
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

function compact(text: string) {
  return text.replace(/\s+/gu, ' ').trim()
}

function distinctFacts<T extends { context: string }>(facts: T[], key: (item: T) => string) {
  const unique = new Map<string, T>()
  for (const fact of facts) {
    const context = compact(fact.context)
    // A qualified version of the same label can replace its shorter form.
    const normalized = context.toLowerCase().replace(/[.,;:]+$/gu, '')
    const id = key(fact) + ':' + normalized
    if (!unique.has(id)) unique.set(id, { ...fact, context })
  }
  return [...unique.values()]
}

export function merge(summary: Findings, parts: Findings[]): Findings {
  function unique(values: string[]) {
    const seen = new Set<string>()
    return values.map(compact).filter((v) => {
      const key = v.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  return {
    ...summary,
    entities: {
      people: unique(parts.flatMap((p) => p.entities.people)),
      organizations: unique(parts.flatMap((p) => p.entities.organizations)),
    },
    amounts: dedupeAmounts(parts.flatMap((p) => p.amounts)),
    dates: distinctFacts(
      parts.flatMap((p) => p.dates),
      (d) => d.date,
    ),
    keywords: unique(parts.flatMap((p) => p.keywords)),
  }
}

const isoDate = z.iso.date()
// A month in a report does not imply the first day.
export function filterMonthlyDates(result: Findings, pages: Page[]) {
  const locale = result.document.language
  if (locale !== 'pl' && locale !== 'en') return result
  const text = pages
    .map((p) => p.text)
    .join('\n')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
  const full = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'pl', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const us = new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  function confirmed(date: string) {
    const time = new Date(date)
    const [y, m, d] = date.split('-')
    const day = '0?' + Number(d)
    const month = '0?' + Number(m)
    const numeric = day + '[./-]' + month + '[./-]' + y
    const named = full.format(time).toLowerCase()
    const american = us.format(time).toLowerCase().replace(',', '(?:st|nd|rd|th)?,?')
    const patterns = [date, numeric, '0?' + named]
    if (locale === 'en') patterns.push(american, month + '/' + day + '/' + y)
    return new RegExp('(?:^|[^0-9])(?:' + patterns.join('|') + ')(?![0-9])', 'u').test(text)
  }
  const dates = result.dates.filter(({ date }) => !date.endsWith('-01') || confirmed(date))
  // A rate's effective date may only be present in its description.
  for (const { context } of result.amounts) {
    if (context.length > 100 || dates.length >= 18) continue
    for (const match of context.matchAll(
      /\b(?:\d{4}-\d{2}-\d{2}|(\d{1,2})\.(\d{1,2})\.(\d{4}))\b/gu,
    )) {
      const date = !match[3]
        ? match[0]
        : match[3] + '-' + match[2].padStart(2, '0') + '-' + match[1].padStart(2, '0')
      if (isoDate.safeParse(date).success && confirmed(date) && !dates.some((d) => d.date === date))
        dates.push({ date, context })
    }
  }
  const document = { ...result.document }
  if (document.date?.endsWith('-01') && !confirmed(document.date)) document.date = null
  return { ...result, document, dates }
}

export function normalizeFindings(result: Findings, pages: Page[]) {
  const checked = filterMonthlyDates(includeQuotedAmounts(result, pages), pages)
  return {
    ...checked,
    summary: checked.summary.map((sentence) => {
      const clean = compact(sentence).replace(/ +([,.;:!?])/gu, '$1')
      return /[.!?…。！？]["”»]?$/u.test(clean) ? clean : clean + '.'
    }),
    dates: checked.dates.sort((a, b) => a.date.localeCompare(b.date)),
  }
}
