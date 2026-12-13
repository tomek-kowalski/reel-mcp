## Instalacja (Windows 10 / 11)

1. Pobierz plik **Claude-Reels-Setup-x64.exe** (poniżej, w sekcji Assets).
2. Uruchom instalator i kliknij **„Zainstaluj”**.
3. Wykonaj wymagane potwierdzenie w Claude Desktop, jeśli się pojawi.
4. Otwórz Claude i opisz rolkę, którą chcesz przygotować.
5. Wybierz własne zdjęcia i filmy, jeśli chcesz je wykorzystać.

Instalator nie jest jeszcze podpisany certyfikatem wydawcy – Windows może pokazać ostrzeżenie SmartScreen
(„System Windows ochronił ten komputer”). Kliknij „Więcej informacji” → „Uruchom mimo to”.

## Co nowego

- Instalator Windows (`Claude-Reels-Setup-x64.exe`): wykrywa Claude Desktop (wersję ze Sklepu Microsoft i klasyczną),
  a jeśli go brakuje – proponuje instalację. Dodaje generator rolek, zachowując wszystkie inne ustawienia i dodatki,
  sprawdza działanie i uruchamia Claude ponownie. Zawiera wszystko, co potrzebne (Node.js, przeglądarkę do renderowania,
  FFmpeg). Standardowe odinstalowanie zachowuje Twoje filmy i identyfikację firmy.
- Własne filmy: MP4, MOV (także z iPhone’a/HEVC), WebM, M4V, AVI, MKV – poziome, pionowe i kwadratowe.
  Program wybiera najlepsze fragmenty, kadruje je do pionu bez rozciągania, łączy ze zdjęciami i zostawia oryginalny
  dźwięk tam, gdzie ma sens (muzyka jest wtedy ściszana). Można wskazać cały folder z materiałami.
- Bez pytań Zapory systemu Windows: pomocnicze serwery działają tylko na tym komputerze.

Dla zaawansowanych: `claude-reels-…-win32-x64.mcpb` to pakiet rozszerzenia do ręcznej instalacji w Claude Desktop
(Ustawienia → Rozszerzenia → Zaawansowane). Nie instaluj obu wersji. `SHA256SUMS.txt` zawiera sumy kontrolne plików.
