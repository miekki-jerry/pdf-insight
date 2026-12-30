# PDF Insight

[Otwórz demo](https://pdf-insight-murex.vercel.app/) · [GitHub Pages](https://miekki-jerry.github.io/pdf-insight/) · [Stan wdrożenia](https://github.com/miekki-jerry/pdf-insight/actions/workflows/pages.yml) · [Jak korzystałem z AI](AI_LOG.md)

Przeciągnij PDF albo wybierz go z dysku. W wyniku znajdziesz podsumowanie, najważniejsze punkty, kwoty, daty, osoby i organizacje. Możesz obejrzeć, skopiować i pobrać ten sam JSON. Używaj dokumentów bez poufnych danych.

![Ekran wgrywania PDF w działającej aplikacji](docs/home.png)

![Wynik dla przykładowej oferty warsztatów fotograficznych](docs/workshops.png)

## Od pliku do wyniku

1. `src/main.tsx` obsługuje wybór pliku, upuszczenie, postęp, błąd i ponowienie. `src/lib/file.ts` sprawdza MIME, sygnaturę i rozmiar.
2. `src/lib/pdf.ts` uruchamia PDF.js w przeglądarce. Import workera przez Vite z `?url` uwzględnia prefiks Pages. Dla strony poniżej 20 znaków lub strony z obrazem i mniej niż 180 znakami aplikacja tworzy dodatkowo JPEG o dłuższym boku 1800 px.
3. `src/api/analyze.ts` wysyła tekst i skany przez HTTPS. Nazwa pliku i liczba stron w wyniku pochodzą z przeglądarki. Serwer nie potrzebuje binarnego PDF.
4. `api/analyze.ts` sprawdza źródło żądania, limity i schemat. Funkcja Vercel uzyskuje krótkotrwały token OIDC dla AI Gateway. Nie trzeba tworzyć stałego klucza modelu.
5. `server/document.ts` usuwa rozpoznane polecenia skierowane do AI. `server/analyze.ts` oddziela dane znacznikami z losowym UUID, wysyła je jako wiadomość użytkownika i przekazuje GPT-5.4 nano ścisły schemat JSON. Model nie ma narzędzi. Serwer sprawdza wynik w Zod i powtarza generowanie raz przy błędnej strukturze.
6. Do 48 tys. znaków jedna analiza zachowuje cały kontekst. Większe dokumenty są dzielone i analizowane fragmentami. Model tworzy wspólny opis, a kod scala listy szczegółów i usuwa powtórzenia. Dla polskiego, angielskiego i niemieckiego kod szuka dominującego języka. Jeśli brakuje wyraźnej przewagi albo dokument składa się głównie ze skanów, decyduje model.
7. `server/money.ts` szuka kwot z odpowiadającą im walutą, porównuje pozycje i uzupełnia wybrane sumy faktur, jeśli kwoty netto i VAT dają brutto z dokładnością do grosza. `server/document.ts` porządkuje daty i sprawdza pierwsze dni miesiąca w polskich i angielskich dokumentach.
8. `src/lib/schema.ts` sprawdza dane także przed wyświetleniem. Zdania podsumowania są łączone w jeden tekst. `src/components/Results.tsx` renderuje wynik i tworzy plik JSON. `src/lib/history.ts` przechowuje do pięciu wyników w localStorage. Historię można wyczyścić.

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
- Ustaw w GitHub Actions zmienną repozytorium `VITE_API_URL` na produkcyjny adres kończący się `/api/analyze`. W ustawieniach Pages wybierz GitHub Actions. Push na main uruchamia lint i testy, następnie build i deploy. Do Pages trafia wyłącznie `dist/`. Domyślnie workflow działa na `ubuntu-latest`.
- Przy zmianie nazwy repozytorium zmień `base` w Vite. W backendzie `ALLOWED_ORIGIN` to dokładny adres origin Pages bez ścieżki, a `APP_ORIGIN` to adres kopii na tym samym serwerze co API. Domyślne wartości podaje `.env.example`. Nie dodawaj końcowego ukośnika. Build tworzy `404.html` dla Pages.

## Ograniczenia

- Jeden PDF do 10 MB, maksymalnie 100 stron, 120 tys. znaków i do 8 obrazów o łącznym rozmiarze do 3,5 MB. Żądanie API do 4 MB, każdy zakodowany obraz do 1 MB. Nadmiarowe skany są pomijane z ostrzeżeniem i listą numerów w `skippedScans`. Tekst tych stron pozostaje w analizie.
- Rozpoznawanie skanów opiera się na modelu multimodalnym. Mały druk, złożone tabele i skany z częściową warstwą tekstową mogą dać niepełne wyniki. Model wybiera do 30 kwot i 18 dat na fragment. Kod może pominąć kwotę o nietypowym zapisie lub datę zapisaną słownie. Weryfikacja obecności liczby i waluty w tekście nie potwierdza ich kontekstu. Dla obrazów porównanie opiera się na transkrypcji z tego samego modelu. Przy łączeniu długiego dokumentu listy mogą być dłuższe. Model może pomylić fakty mimo prawidłowej struktury JSON. Sprawdź istotne dane w źródle.
- Filtr poleceń jest heurystyczny i może pominąć zwykły tekst lub przepuścić nietypowe polecenie. CORS ogranicza przeglądarki do domeny demo. Produkcja ma regułę Vercel Firewall dla POST na /api/analyze (5 żądań na IP w stałym oknie 60 s). W nowym projekcie ustaw tę regułę osobno. Dodatkowy licznik w funkcji działa tylko w jednej instancji i zeruje się przy jej restarcie.
- Czas zależy od obciążenia i dostępności limitów dostawcy. Serwer przerywa oczekiwanie na model po 26 sekundach. Obsługa błędu pozwala ponowić próbę.
- Tekst i skany przetwarzają zewnętrzne usługi AI. Historia jest dostępna dla skryptów z tego samego originu, również innych projektów na tej samej domenie GitHub Pages.
