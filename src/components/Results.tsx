import { useState } from 'react'
import {
  Braces,
  Copy,
  Download,
  FileText,
  AlignLeft,
  CalendarDays,
  Coins,
  Users,
} from 'lucide-react'
import type { Analysis } from '../lib/schema'

function download(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name.replace(/\.pdf$/i, '') + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function Results({ data }: { data: Analysis }) {
  const [copyStatus, setCopyStatus] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(json)
      setCopyStatus('Skopiowano')
    } catch {
      setCopyStatus('Zaznacz tekst w podglądzie i skopiuj ręcznie.')
      setRaw(true)
    }
  }
  const [raw, setRaw] = useState(false)
  const { document: doc, summary, keyPoints, amounts, dates, entities, keywords } = data
  const json = JSON.stringify(data, null, 2)
  return (
    <article>
      <div className="bar">
        <div className="label">
          <FileText size={17} />
          {doc.fileName}
        </div>
        <div className="actions">
          <button aria-pressed={raw} onClick={() => setRaw(!raw)}>
            {raw ? <AlignLeft /> : <Braces />}
            {raw ? 'Wynik' : 'Podgląd JSON'}
          </button>
          <button onClick={copy}>
            <Copy />
            Kopiuj JSON
          </button>
          <button className="primary" onClick={() => download(json, doc.fileName)}>
            <Download />
            Pobierz JSON
          </button>
        </div>
      </div>
      <div role="status">{copyStatus}</div>
      <h1>{doc.title ?? doc.fileName}</h1>
      <div className="meta">
        {doc.type} · {doc.language?.toUpperCase() ?? '—'} · stron {doc.pages}
        {doc.date && ' · ' + doc.date}
      </div>
      {data.skippedScans?.length ? (
        <p role="alert">
          Niepełny wynik. Ze względu na limit obrazów pominięto skany stron{' '}
          {data.skippedScans.join(', ')}. Prześlij je w osobnym pliku.
        </p>
      ) : null}
      {raw ? (
        <pre tabIndex={0}>{json}</pre>
      ) : (
        <div className="grid">
          <div>
            <section>
              <h2>
                <AlignLeft />
                Podsumowanie
              </h2>
              <p>{summary}</p>
              <h2>Najważniejsze punkty</h2>
              <ul>
                {keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            </section>
            <section>
              <h2>
                <Users />
                Organizacje i osoby
              </h2>
              <p>{entities.organizations.join(' · ') || 'Brak organizacji'}</p>
              <p>{entities.people.join(' · ') || 'Brak osób'}</p>
              {keywords.length > 0 && (
                <>
                  <h2>Słowa kluczowe</h2>
                  <div className="tags">
                    {keywords.map((word, i) => (
                      <span key={i}>{word}</span>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
          <div>
            <section>
              <h2>
                <Coins />
                Kwoty
              </h2>
              {!amounts.length && 'Brak wskazanych kwot'}
              {amounts.map(({ value, currency, context }, i) => (
                <div className="row" key={i}>
                  <b>
                    {value.toLocaleString('pl-PL', { maximumFractionDigits: 8 })} {currency}
                  </b>
                  <span>{context}</span>
                </div>
              ))}
            </section>
            <section>
              <h2>
                <CalendarDays />
                Daty
              </h2>
              {!dates.length && 'Brak pełnych dat'}
              {dates.map(({ date, context }, i) => (
                <div className="row" key={i}>
                  <b>{date}</b>
                  <span>{context}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
      <p className="note">
        Wynik wygenerowany przez AI. Porównaj istotne informacje z dokumentem źródłowym.
      </p>
    </article>
  )
}
