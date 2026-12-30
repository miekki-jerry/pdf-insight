import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpFromLine,
  Plus,
  RotateCcw,
  ShieldCheck,
  FileText,
  History,
  ChevronRight,
  LoaderCircle,
  CircleAlert,
  FileSearch,
  Braces,
  ListChecks,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource-variable/ibm-plex-sans'
import './style.css'
import { analyze } from './api/analyze'
import { Notice } from './lib/file'
import type { Analysis } from './lib/schema'
import { readHistory, saveHistory } from './lib/history'
import { Results } from './components/Results'

function App() {
  const [history, setHistory] = useState(readHistory)
  const [storageError, setStorageError] = useState(false)
  const [result, setResult] = useState<Analysis>()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const file = useRef<File | null>(null)
  const main = useRef<HTMLElement>(null)

  const initialHistory = useRef(history)
  useEffect(() => {
    if (history !== initialHistory.current) setStorageError(!saveHistory(history))
  }, [history])
  function open(item?: Analysis) {
    file.current = null
    setResult(item)
    setError('')
    main.current?.focus()
    window.scrollTo(0, 0)
  }
  async function run(next?: File | null) {
    if (!next || progress) return
    file.current = next
    setError('')
    setProgress('Sprawdzam plik…')
    try {
      const item = await analyze(next, setProgress)
      setHistory((previous) => [item, ...previous].slice(0, 5))
      open(item)
    } catch (e) {
      setError(
        e instanceof Notice
          ? e.message
          : 'Nie udało się połączyć z usługą analizy. Spróbuj ponownie.',
      )
    } finally {
      setProgress('')
    }
  }
  return (
    <>
      <header>
        <div className="wrap">
          <div className="brand">
            <img width="34" height="34" alt="" src={import.meta.env.BASE_URL + 'mark.svg'} />
            PDF Insight
          </div>
          {result ? (
            <button onClick={() => open()}>
              <Plus />
              Nowa analiza
            </button>
          ) : (
            <span className="label">Analiza dokumentów</span>
          )}
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="wrap">
        {result ? (
          <Results data={result} />
        ) : (
          <div className="home">
            <h1>
              Co zawiera Twój PDF<span>?</span>
            </h1>
            <p className="lead">
              Wgraj dokument, aby zobaczyć podsumowanie, najważniejsze fakty i dane do pobrania.
            </p>
            <div
              className={'drop ' + (drag ? 'active' : '')}
              onDragOver={(e) => {
                e.preventDefault()
                if (!progress) setDrag(true)
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
              }}
              onDrop={(e) => {
                e.preventDefault()
                setDrag(false)
                if (progress) return
                if (e.dataTransfer.files.length !== 1) {
                  file.current = null
                  setError('Wybierz jeden dokument naraz.')
                  return
                }
                void run(e.dataTransfer.files[0])
              }}
            >
              <input
                ref={input}
                hidden
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => {
                  void run(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              {progress ? (
                <div role="status">
                  <LoaderCircle className="spin" />
                  <h2>{progress}</h2>
                  <p>{file.current?.name}</p>
                </div>
              ) : (
                <>
                  {error ? (
                    <div role="alert">
                      <CircleAlert className="warn" />
                      <h2>{error}</h2>
                    </div>
                  ) : (
                    <>
                      <div className="art" aria-hidden="true">
                        <div className="paper">
                          <i />
                          <i />
                          <i />
                          <i />
                          <strong>PDF</strong>
                        </div>
                      </div>
                      <h2>{drag ? 'Upuść plik tutaj' : 'Przeciągnij i upuść PDF'}</h2>
                      <p>Jeden plik do 10 MB</p>
                    </>
                  )}
                  <div className="actions">
                    {error && file.current && (
                      <button onClick={() => void run(file.current)}>
                        <RotateCcw />
                        Ponów
                      </button>
                    )}
                    <button className="primary" onClick={() => input.current?.click()}>
                      <ArrowUpFromLine />
                      {error ? 'Zmień plik' : 'Wybierz plik'}
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className="privacy">
              <ShieldCheck />
              <span>
                Tekst i obrazy skanów trafiają do API AI. Wyniki zapisują się w tej przeglądarce.
                Nie wgrywaj poufnych danych.
              </span>
            </div>
            {history.length ? (
              <section className="history">
                <div className="bar">
                  <h2>
                    <History />
                    Ostatnie analizy
                  </h2>
                  <button
                    disabled={Boolean(progress)}
                    className="link"
                    onClick={() => setHistory([])}
                  >
                    Wyczyść historię
                  </button>
                </div>
                {history.map((item, i) => (
                  <button
                    disabled={Boolean(progress)}
                    className="entry"
                    key={i}
                    onClick={() => open(item)}
                  >
                    <FileText />
                    <span>{item.document.fileName}</span>
                    <ChevronRight />
                  </button>
                ))}
              </section>
            ) : (
              <div className="features">
                <span>
                  <FileSearch />
                  Podsumowanie
                </span>
                <span>
                  <ListChecks />
                  Kluczowe dane
                </span>
                <span>
                  <Braces />
                  Eksport JSON
                </span>
              </div>
            )}
          </div>
        )}
        {storageError && <p role="alert">Nie udało się zmienić historii w pamięci przeglądarki.</p>}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
