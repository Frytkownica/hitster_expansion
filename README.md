# Hitster Expansion

## Graj na telefonie

Aplikacja jest przeznaczona do używania na telefonie — nie musisz pobierać
repozytorium ani uruchamiać jej lokalnie.

- **Android:** pobierz i zainstaluj [najnowszy APK z GitHub Releases](https://github.com/Frytkownica/hitster_expansion/releases/latest).
- **iPhone:** użyj przeglądarki Firefox i otwórz [hitster_expansion](https://frytkownica.github.io/hitster_expansion/).

Statyczna aplikacja webowa do grania w domowa wersje Hitstera z wlasnymi
kartami QR i lokalna baza utworow.

## Co robi aplikacja

- skanuje kody QR w formacie `hitsterexp:<qr_code_id>`,
- laduje wybrane paczki z katalogu `songs/`,
- losuje jeden utwor przypisany do zeskanowanej karty,
- w Bingo odtwarza kolor, zapowiedź kategorii i zadanie przez łącznie co najmniej 4 sekundy na ekranie,
- przygotowuje odtwarzacz Spotify bez uruchamiania muzyki. Na telefonie włącza utwór po odwróceniu ekranu w dół i pokazuje odpowiedź po potwierdzeniu postępu odtwarzania,
- pokazuje wykonawce, tytul, rok i oznaczenie wspolpracy,
- odtwarza podglad utworu przez Spotify Embed, jezeli rekord ma `spotify_id`,
- zapamietuje wybor paczek w `localStorage`.

Nie ma juz backendu ani Supabase w runtime. Wszystkie dane sa czytane z plikow
JSON hostowanych razem ze strona.

## Struktura projektu

```text
index.html              # ekran aplikacji
styles.css              # wyglad i animacje
app.js                  # logika gry, skaner, paczki, Spotify Embed
audio/                  # nagrania Róży do Bingo
songs/packs.json        # lista dostepnych paczek
songs/standard.json     # glowna baza kart i utworow
vendor/pretext/         # dopasowanie tekstu
vendor/jsqr/            # lokalny dekoder QR, również dla odwróconych kolorów
pack-metadata.cjs       # walidacja paczek i aktualizacja liczby utworów oraz lat
tests/
  test_orientation.js   # testy skanera, odtwarzania i czujnika
  test_bingo.js         # testy losowania i przebiegu rundy Bingo
  test_tutorial.cjs     # testy samouczka i jego nagrań
  test_helpers.js       # wspólne środowisko testowe przeglądarki i Spotify
```

## Format paczki

`songs/packs.json` wskazuje pliki z paczkami:

```json
{
  "name": "Standard Expansion",
  "file": "standard.json",
  "songs": 321,
  "description": "Standardowe rozszerzenie z bazowymi piosenkami",
  "years_min": 1965,
  "years_max": 2026,
  "set": [1, 2, 3]
}
```

Kazdy plik paczki zawiera liste kart. Jedna karta moze miec kilka utworow;
aplikacja tasuje je i wybiera kolejny przy skanowaniu tego samego QR.

```json
{
  "qr_code_id": "1965_1",
  "songs": [
    {
      "year": 1965,
      "title": "Like a Rolling Stone",
      "artist": "Bob Dylan",
      "collab": false,
      "spotify_id": "3AhXZa8sUQht0UEdBJgpGc"
    }
  ]
}
```

QR dla powyzszej karty powinien zawierac:

```text
hitsterexp:1965_1
```

## Przeglad utworow paczki

Uruchom lokalny przeglad utworow, podajac plik JSON paczki:

```bash
python scripts/review_pack.py songs/standard.json
```

Bez argumentu program otworzy okno wyboru pliku. Przegladaj utwory przyciskami;
Previous i Next automatycznie uruchamiaja podglad wybranego utworu.
`Jump to year` przechodzi do pierwszego utworu z tego dokladnego roku. Widoczne
sa wszystkie pola wybranego utworu oraz ID karty, bez listy pozostalych piosenek
z tej karty. Przycisk `Play preview` uruchamia podglad przez ukryty odtwarzacz
Spotify IFrame API, zgodnie ze strona aplikacji.

## Test

```bash
npm test
```

Testy sprawdzają skaner, symulowane odtwarzanie Spotify, obrót telefonu,
samouczek i zgodność danych paczek. Po edycji utworów uruchom `npm run packs`,
aby przeliczyć liczbę piosenek oraz zakres lat w `songs/packs.json`.
Przygotowanie wersji dla GitHub Pages wykonuje ten krok automatycznie.

## Wdrozenie

Aplikacja nadaje sie do GitHub Pages albo dowolnego hostingu statycznego.
Wystarczy opublikowac pliki z repozytorium. Kamera w przegladarce wymaga
bezpiecznego kontekstu, czyli `https://` albo `localhost`.
