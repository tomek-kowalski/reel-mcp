## Instalacja (Windows 10 / 11) – wersja beta

1. Pobierz plik **`claude-reels-0.3.0-win32-x64.mcpb`** (poniżej, w sekcji Assets).
2. Przeciągnij go do okna **Claude Desktop** (albo: Settings → Extensions → Advanced settings → Install Extension…).
3. Kliknij **Install**.
4. Napisz w nowej rozmowie, jaką rolkę chcesz przygotować.

Instrukcja z ilustracjami: https://github.com/tomek-kowalski/reel-mcp/blob/main/desktop/docs/instalacja.md

Rozszerzenie instaluje się w Claude Desktop, bez osobnego instalatora. Jeśli masz wersję 0.2.0 zainstalowaną programem
`Claude-Reels-Setup-x64.exe`, najpierw ją odinstaluj (Ustawienia Windows → Aplikacje). Twoje filmy i logo firmy zostają.

## Co nowego

- Instalacja bezpośrednio w Claude Desktop (plik `.mcpb`) jako główna forma instalacji.
- Przeglądarka do renderowania jest w pakiecie: pierwsza rolka powstaje bez pobierania czegokolwiek.
- Naprawione dwie biblioteki silnika wideo (`msvcr100.dll`, `zlib1.dll`) z uszkodzonym wpisem podpisu.

Pliki dla macOS i Linuksa (`darwin`, `linux`) pobierają przeglądarkę do renderowania przy pierwszym użyciu.
`SHA256SUMS.txt` zawiera sumy kontrolne opublikowanych plików.
