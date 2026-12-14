## Instalacja (Windows 10 / 11) – wersja beta

1. Pobierz plik **`claude-reels-0.3.3-win32-x64.mcpb`** (poniżej, w sekcji Assets).
2. Przeciągnij go do okna **Claude Desktop** (albo: Settings → Extensions → Advanced settings → Install Extension…).
3. Kliknij **Install**.
4. Napisz w nowej rozmowie, jaką rolkę chcesz przygotować.

Instrukcja z ilustracjami: https://github.com/tomek-kowalski/reel-mcp/blob/main/desktop/docs/instalacja.md

Rozszerzenie instaluje się w Claude Desktop, bez osobnego instalatora. Jeśli masz już wcześniejszą wersję 0.3.x: w Claude Desktop otwórz Settings → Extensions, usuń Claude Reels, a potem przeciągnij nowy plik do okna Claude. Jeśli masz wersję 0.2.0 zainstalowaną programem
`Claude-Reels-Setup-x64.exe`, najpierw ją odinstaluj (Ustawienia Windows → Aplikacje). Twoje filmy i logo firmy zostają.

## Co nowego w 0.3.3

- Aktualizacja i odinstalowanie zawsze się udają: przeglądarka do renderowania i FFmpeg działają z kopii w folderze
  danych, więc Claude Desktop może w każdej chwili zastąpić pliki rozszerzenia (wcześniej aktualizacja mogła zostawić
  niekompletne rozszerzenie, które się nie uruchamiało).
- Claude Desktop nie pokazuje już starego okna rozmowy z poprzedniej wersji (przyczyna paska zatrzymanego na 12%).

## Co nowego w 0.3.2

- Naprawiony pasek postępu w rozmowie: nie zatrzymuje się już na 12%, pokazuje postęp do końca i wyświetla
  gotową rolkę. Okno rozmowy pyta o stan aż do zakończenia, bez limitu czasu.
- Gdyby okno rozmowy przestało się odświeżać, gotowy film otworzy się automatycznie w odtwarzaczu Windows.

## Co nowego w 0.3.1

- Koniec mylących komunikatów: rolka, która powstaje, nie jest już opisywana jako „nie udało się utworzyć”.
  Przyczyną było kilka równoczesnych procesów rozszerzenia w Claude Desktop, które błędnie uznawały trwające
  tworzenie za przerwane.
- Bez limitu czasu: dłuższe rolki tworzą się tak długo, jak trzeba, a postęp pokazuje pasek w rozmowie.
- Czytelne komunikaty: „Trwa tworzenie rolki.”, „Wykryto problem z jednym z materiałów. Trwa automatyczne
  dostosowanie.”, „Rolka została utworzona. Niektóre materiały zostały pominięte lub automatycznie dostosowane.”
  Komunikat „Nie udało się utworzyć rolki.” pojawia się tylko wtedy, gdy rolki naprawdę nie da się utworzyć.
- Pominięte pliki i inne drobne problemy są uwagami, a nie błędami; lista uwag jest widoczna przy gotowej rolce.
- Przed komunikatem o sukcesie sprawdzany jest gotowy plik MP4 (rozdzielczość, długość, kontrola jakości).
- Bardzo długie słowa w napisach (np. niemieckie) są poprawnie dzielone i mieszczą się na ekranie.

Pliki dla macOS i Linuksa (`darwin`, `linux`) pobierają przeglądarkę do renderowania przy pierwszym użyciu.
`SHA256SUMS.txt` zawiera sumy kontrolne opublikowanych plików.
