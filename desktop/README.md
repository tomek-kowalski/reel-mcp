# Rolki dla Claude – Facebook i Instagram w jednym kliknięciu

**Claude Reels** to rozszerzenie do aplikacji **Claude Desktop**. Opisujesz zwykłymi słowami, jakiej rolki
potrzebujesz, i wskazujesz zdjęcia albo adres strony. Gotowy film MP4 (pionowy 1080×1920) pojawia się
w rozmowie razem z przyciskiem **„Zapisz film”** i opisami na Facebooka i Instagrama do skopiowania.

Nie potrzebujesz terminala, programowania ani dodatkowych programów.

---

## Instalacja (jednorazowo, ok. 2 minuty)

1. Pobierz plik **Claude-Reels-Setup-x64.exe**:
   **https://github.com/tomek-kowalski/reel-mcp/releases/latest/download/Claude-Reels-Setup-x64.exe**
2. Uruchom instalator i kliknij **„Zainstaluj”**.
3. Wykonaj wymagane potwierdzenie w Claude Desktop, jeśli się pojawi.
4. Otwórz Claude i opisz rolkę, którą chcesz przygotować.
5. Wybierz własne zdjęcia i filmy, jeśli chcesz je wykorzystać.

Instalator wszystko robi sam: sprawdza, czy masz Claude Desktop, dodaje do niego generator rolek
(Twoje ustawienia i inne dodatki zostają bez zmian) i na koniec uruchamia Claude ponownie.
Nie musisz instalować niczego więcej.

**Jeśli nie masz jeszcze Claude Desktop**, instalator to wykryje i pokaże przycisk
**„Zainstaluj Claude Desktop”**. Gdy zainstalujesz Claude i zalogujesz się, instalator sam przejdzie dalej.

**Ostrzeżenie Windows („System Windows ochronił ten komputer”).** Instalator nie jest jeszcze podpisany
certyfikatem wydawcy, więc Windows SmartScreen może wyświetlić ostrzeżenie. Kliknij **„Więcej informacji”**,
a potem **„Uruchom mimo to”**. To jednorazowy krok przy pobieraniu. Także podpisany instalator nowego
wydawcy może przez pewien czas wywoływać to ostrzeżenie, dopóki Windows nie zbierze jego reputacji.
Pobieraj instalator tylko ze strony Releases tego repozytorium i porównaj sumę z `SHA256SUMS.txt`.

## Jak zrobić rolkę

Napisz w Claude na przykład:

> Przygotuj rolkę na Facebooka i Instagrama promującą nasze nowe meble. Wykorzystaj załączone zdjęcia.

1. Otworzy się zwykłe okno wyboru plików. **Zaznacz zdjęcia** (i ewentualnie krótkie filmy) i kliknij „Otwórz”.
2. Claude przygotuje scenariusz, animacje, napisy, muzykę i opisy, a potem utworzy film.
   Postęp widać w rozmowie („Tworzę rolkę…”, „Dodaję animacje…”).
3. Gdy film jest gotowy, odtwarza się w rozmowie. Kliknij **„Zapisz film”**, żeby zapisać go w wybranym miejscu.
   Opisy skopiujesz przyciskiem **„Kopiuj”**.

Filmy zapisują się też automatycznie w folderze **Wideo → Claude Reels**.

### Własne filmy (MP4, MOV z telefonu i inne)

> Przygotuj rolkę na Facebooka i Instagrama z tych trzech filmów i pięciu zdjęć.

> Przygotuj rolkę promującą nasze nowe meble. Mam własne filmy i zdjęcia.

W oknie wyboru możesz zaznaczyć jednocześnie zdjęcia i filmy albo wskazać cały folder.
Obsługiwane są filmy MP4, MOV (także z iPhone’a/HEVC), WebM, M4V, AVI i MKV, poziome, pionowe i kwadratowe.
Program sam wybiera najlepsze fragmenty, kadruje je do pionu bez rozciągania (poziome nagrania pokazuje w całości
na rozmytym tle, żeby nie uciąć produktu), łączy je ze zdjęciami, dodaje napisy, logo i muzykę, a oryginalny dźwięk zostawia tam, gdzie ma sens.
Twoje pliki nigdy nie są zmieniane ani wysyłane do internetu.

Przykładowe zmiany: „Wykorzystaj więcej drugiego filmu.”, „Usuń pierwsze pięć sekund.”, „Zostaw oryginalny dźwięk.”,
„Usuń dźwięk z nagrań.”, „Nie przycinaj boków filmu.”

Zamiast zdjęć możesz podać stronę internetową:

> Zrób rolkę o naszej ofercie: www.twojafirma.pl

### Zmiany zwykłymi słowami

Napisz w rozmowie albo w polu „Co zmienić?” pod filmem:

- „Zrób krótszą rolkę.”
- „Dodaj nasze logo.” (Claude poprosi o wskazanie pliku z logo)
- „Zmień muzykę na spokojniejszą.” albo „Bez muzyki.”
- „Pokaż więcej zdjęć produktu.”
- „Zrób to bardziej dynamicznie.”
- „Przygotuj wersję po niemiecku.” (lub po angielsku)

### Twoja firma: logo i kolory

> Zapamiętaj to logo i kolory jako identyfikację naszej firmy.

Od tej chwili kolejne rolki używają Twojego logo, kolorów i strony www.

## Co warto wiedzieć

- Filmy powstają **z Twoich materiałów** (zdjęć, filmów, strony). To nie są obrazy generowane przez AI.
- Tekst opiera się tylko na tym, co napiszesz albo co jest na Twojej stronie. Program nie wymyśla cech produktu, cen ani opinii klientów.
- Nic nie jest publikowane automatycznie. Film i opisy wstawiasz na Facebooka i Instagrama sam albo przez osobne narzędzie do publikacji, po swojej akceptacji.
- Muzyka w tle jest generowana przez program i wolna od opłat licencyjnych. Możesz też dodać własny utwór, do którego masz prawa.
- Lektor (opcjonalny) korzysta z głosów zainstalowanych w systemie Windows. Jeśli nie ma polskiego głosu, film powstaje bez lektora.
- Zdjęcia z iPhone’a w formacie HEIC: na iPhonie wybierz Ustawienia → Aparat → Formaty → „Najbardziej zgodne” albo wyślij zdjęcia jako JPG.

## Okna systemowe i pytania o zgodę

Te potwierdzenia pochodzą od Windows albo od Claude, nie od rozszerzenia, i pojawiają się zwykle tylko raz:

| Kiedy | Co zobaczysz | Co zrobić |
|---|---|---|
| Pobieranie instalatora | Windows SmartScreen: „System Windows ochronił ten komputer” (instalator nie jest jeszcze podpisany) | „Więcej informacji” → „Uruchom mimo to” |
| Instalacja | Okno instalatora Claude Reels | „Zainstaluj” |
| Koniec instalacji | Claude Desktop uruchamia się ponownie | Nic |
| Pierwsze użycie funkcji rozszerzenia | Claude może zapytać o zgodę na użycie narzędzia (np. „Tworzenie rolki”) | „Zezwól zawsze” (Always allow), żeby nie pytał ponownie |
| Wybór zdjęć | Zwykłe okno „Otwórz” Windows | Zaznacz pliki, kliknij „Otwórz” |
| Zapis filmu | Zwykłe okno „Zapisz jako” Windows | Wybierz miejsce, kliknij „Zapisz” |
| Firmy z ograniczeniami | Administrator może wyłączyć w Claude Desktop lokalne narzędzia – instalator wtedy o tym poinformuje | Poproś administratora o zgodę |

Typowy przebieg to **opis + wybór zdjęć + „Zapisz film”**. Po wybraniu materiałów to jedno kliknięcie.

## Aktualizacje i odinstalowanie

Nowa wersja: pobierz i uruchom nowy **Claude-Reels-Setup-x64.exe** (ten sam link). Twoje filmy, zapisane logo firmy
i inne dodatki Claude zostają bez zmian.

Odinstalowanie: **Ustawienia Windows → Aplikacje → Zainstalowane aplikacje → Claude Reels → Odinstaluj**.
Usuwany jest tylko generator rolek; Twoje filmy i zdjęcia zostają.

## Pomoc

Jeśli coś nie działa, rozszerzenie pokaże krótkie wyjaśnienie i jedną sugestię. Szczegóły techniczne są zapisane
w pliku dziennika (dla osoby, która pomaga): `%LOCALAPPDATA%\ClaudeReels\logs\claude-reels.log`.
Zgłoszenia: https://github.com/tomek-kowalski/reel-mcp/issues

---

## Dla programistów

Dla zaawansowanych: w wydaniu jest też plik `claude-reels-…-win32-x64.mcpb` (pakiet rozszerzenia Claude Desktop),
który można zainstalować ręcznie w Claude Desktop (Ustawienia → Rozszerzenia → Zaawansowane → Zainstaluj rozszerzenie…).
Nie instaluj obu wersji jednocześnie.

| Ścieżka | Zawartość |
|---|---|
| `src/mcp/` | Serwer MCP (stdio) uruchamiany przez Claude Desktop; narzędzia i zasób MCP App |
| `src/ui/` | Widok w rozmowie (MCP App): postęp, podgląd, zapis, kopiowanie, prośba o zmianę |
| `src/creative/` | Schemat briefu (wypełnia go Claude), automatyczny planer i montaż, generowana muzyka |
| `src/assets/` | Rozpoznawanie formatów, konwersja i skalowanie, analiza filmów i stron internetowych |
| `src/composition/` | Kompozycje Remotion (sceny, animacje); budowane wcześniej do `dist/remotion-bundle` |
| `src/render/` | Renderowanie z automatycznym naprawianiem błędów, pliki wynikowe, opisy |
| `src/validation/` | Kontrola FFprobe, klatek i układu tekstu (wspólna z wtyczką Claude Code) |
| `src/brand/` | Identyfikacja firmy tworzona z poleceń w zwykłym języku |
| `src/deps/` | Ścieżki zapisu, przeglądarka do renderowania, okna systemowe, dziennik, sprawdzanie aktualizacji |
| `src/installer/` | Pomocnik instalatora: wykrywanie Claude Desktop, wpis w konfiguracji, weryfikacja, restart |
| `src/jobs/` | Kolejka w tle, wersje, postęp, zrozumiałe komunikaty błędów |
| `src/tts/` | Opcjonalne usługi (głosy Windows; interfejsy dla innych) |
| `src/publish/` | Przekazanie do osobnego narzędzia publikacji (Meta MCP); niczego nie publikuje |

```bash
cd desktop
npm ci
npm run build                 # dist/: serwer, widok, kompozycje, muzyka, ikona
npm run pack                  # releases/claude-reels-<wersja>-win32-x64.mcpb (--target all: wszystkie systemy)
npm run installer             # releases/Claude-Reels-Setup-x64.exe (Inno Setup 6; zawiera Node.js, przeglądarkę, FFmpeg)
npm run check                 # sprawdzanie typów, lint, testy jednostkowe
npm run test:integration      # prawdziwe konwersje i renderowanie przez serwer
npm run test:e2e              # instalator i pakiet na czystym profilu + pełny przebieg w interfejsie
```

**Instalator:** Inno Setup (`installer/claude-reels.iss`), dla bieżącego użytkownika, bez uprawnień administratora.
Zawiera Node.js (oficjalna wersja, sprawdzona sumą SHA-256), Chrome Headless Shell (wersja przypięta przez Remotion)
i FFmpeg. Dodaje jeden wpis `claude-reels` w `mcpServers` w pliku `claude_desktop_config.json` (udokumentowany
sposób dodawania lokalnych serwerów MCP; pozostałe ustawienia bez zmian, z kopią zapasową) przez
`src/installer/configure.ts`, a potem uruchamia ponownie Claude Desktop. Claude Desktop nie ma udokumentowanego
sposobu automatycznej instalacji pakietu `.mcpb`, dlatego `.mcpb` jest tylko dodatkowym plikiem do instalacji ręcznej.

**Podpis cyfrowy:** wydania (`desktop-v*`) są budowane tylko z podpisem Authenticode (SHA-256, znacznik czasu,
weryfikacja przed publikacją, `SHA256SUMS.txt` liczone po podpisaniu). Konfiguracja konta wydawcy, Microsoft
Artifact Signing lub certyfikatu komercyjnego: [docs/podpisywanie-kodu.md](docs/podpisywanie-kodu.md).

**Architektura:** Claude Desktop uruchamia lokalne serwery MCP i wyświetla w rozmowie interaktywne widoki MCP Apps.
To oficjalnie obsługiwany sposób, by osoba bez wiedzy technicznej dostała graficzny wynik. Wtyczki Claude Code
(folder `plugins/reels` w tym repozytorium) wymagają terminalowego Claude Code. Rozszerzenie działa lokalnie,
bo renderowanie potrzebuje procesora komputera, przeglądarki bez okna i FFmpeg.
