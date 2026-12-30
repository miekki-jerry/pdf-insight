# PDF Insight

[Demo na GitHub Pages](https://miekki-jerry.github.io/pdf-insight/) · [Kopia na Vercel](https://pdf-insight-murex.vercel.app/) · [Jak korzystałem z AI](AI_LOG.md)

Przeciągnij PDF albo wybierz go z dysku. W wyniku znajdziesz podsumowanie, najważniejsze punkty, kwoty, daty, osoby i organizacje. Możesz obejrzeć i pobrać ten sam JSON. Używaj dokumentów bez poufnych danych.

![Ekran wgrywania PDF w działającej aplikacji](docs/home.png)

## Od pliku do wyniku

1. `src/main.tsx` obsługuje wybór pliku, upuszczenie, postęp, błąd i ponowienie. `src/lib/file.ts` sprawdza MIME, sygnaturę i rozmiar.
2. `src/lib/pdf.ts` uruchamia PDF.js w przeglądarce. Import workera przez Vite z `?url` uwzględnia prefiks Pages. Dla strony poniżej 20 znaków lub strony z obrazem i mniej niż 180 znakami aplikacja tworzy dodatkowo JPEG o dłuższym boku 1800 px.
3. `src/api/analyze.ts` wysyła tekst i skany przez HTTPS. Nazwa pliku i liczba stron w wyniku pochodzą z przeglądarki. Serwer nie potrzebuje binarnego PDF.
4. `api/analyze.ts` sprawdza źródło żądania, limity i schemat. Funkcja Vercel uzyskuje krótkotrwały token OIDC dla AI Gateway. Nie trzeba tworzyć stałego klucza modelu.
5. `server/document.ts` usuwa rozpoznane polecenia skierowane do AI. `server/analyze.ts` oddziela dane znacznikami z losowym UUID, wysyła je jako wiadomość użytkownika i przekazuje Gemini 2.5 Flash Lite schemat JSON. Model nie ma narzędzi. Serwer sprawdza wynik w Zod i powtarza generowanie raz przy błędnej strukturze.
6. Do 48 tys. znaków jedna analiza zachowuje cały kontekst. Większe dokumenty są dzielone i analizowane fragmentami. Model tworzy wspólny opis, a kod scala listy szczegółów i usuwa identyczne wpisy.
7. `src/lib/schema.ts` sprawdza dane także przed wyświetleniem. Zdania podsumowania są łączone w jeden tekst. `src/components/Results.tsx` renderuje wynik i tworzy plik JSON. `src/lib/history.ts` przechowuje do pięciu wyników w localStorage. Historię można wyczyścić.

## Uruchomienie

Użyj Node.js 24 i npm. Do pełnej analizy potrzebujesz projektu Vercel z dostępem do AI Gateway oraz zalogowanego Vercel CLI.

```sh
npm ci
cp .env.example .env.local
vercel link
vercel env pull .env.development.local
vercel dev --listen 3000
```

W drugim terminalu uruchom `npm run dev` i otwórz `http://localhost:5173/pdf-insight/`. Zmienna `VITE_API_URL` zawiera pełny adres endpointu. Tylko lokalne środowisko development dopuszcza origin `http://localhost:5173`. Token OIDC pochodzi z Vercel. Nie dodawaj go do zmiennych z prefiksem `VITE_`.

```sh
npm run lint
npm test
npm run build
```

## Wdrożenie

- Backend jest osobną funkcją w projekcie Vercel. Konfiguracja w `vercel.json`. Na tym samym hoście działa kopia frontendu z adresem względnym /api/analyze. Żądania same-origin z tej kopii nie dostają uprawnień CORS. Po zmianie serwera lub schematu wdróż go przez `vercel --prod`.
- Ustaw w GitHub Actions zmienną repozytorium `VITE_API_URL` na produkcyjny adres kończący się `/api/analyze`. W ustawieniach Pages wybierz GitHub Actions. Push na main uruchamia lint i testy, następnie build i deploy. Do Pages trafia wyłącznie `dist/`. Domyślnie workflow działa na `ubuntu-latest`. Przy niedostępności maszyn GitHub właściciel może tymczasowo ustawić zmienną `PAGES_RUNNER` na etykietę izolowanego runnera jednorazowego. Ta opcja dotyczy tylko jego pushy na main.
- Przy zmianie nazwy repozytorium zmień `base` w Vite. Przy innym właścicielu zmień też dozwolony origin w API. Build tworzy `404.html` dla Pages.

## Ograniczenia

- Jeden PDF do 10 MB, maksymalnie 100 stron, 120 tys. znaków i 4 strony rozpoznawane obrazowo. Żądanie API do 4 MB, każdy zakodowany obraz do 1 MB.
- Rozpoznawanie skanów opiera się na modelu multimodalnym. Mały druk, złożone tabele i skany z częściową warstwą tekstową mogą dać niepełne wyniki. Model wybiera do 30 kwot i 18 dat na fragment. Kod dodaje pominięte kwoty zapisane z kodem ISO oraz oznaczone sumy w złotych. Filtr dla polskich raportów odrzuca pierwszy dzień miesiąca, gdy w tekście występuje sam miesiąc i rok, bez potwierdzenia pełnej daty. Może pominąć datę widoczną wyłącznie na skanie, jeśli ten sam miesiąc widnieje w tekście. Przy łączeniu długiego dokumentu listy mogą być dłuższe. Model może pomylić fakty mimo prawidłowej struktury JSON. Sprawdź istotne dane w źródle.
- Filtr poleceń jest heurystyczny i może pominąć zwykły tekst lub przepuścić nietypowe polecenie. CORS ogranicza przeglądarki do domeny demo. Produkcja ma regułę Vercel Firewall dla POST na /api/analyze (5 żądań na IP w stałym oknie 60 s). W nowym projekcie ustaw tę regułę osobno. Dodatkowy licznik w funkcji działa tylko w jednej instancji i zeruje się przy jej restarcie.
- Czas zależy od obciążenia i dostępności limitów dostawcy. Serwer przerywa oczekiwanie na model po 26 sekundach. Obsługa błędu pozwala ponowić próbę.
- Tekst i skany przetwarzają zewnętrzne usługi AI. Historia jest dostępna dla skryptów z tego samego originu, również innych projektów na tej samej domenie GitHub Pages.
