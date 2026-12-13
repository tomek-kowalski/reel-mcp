# Rolki dla Claude – Facebook i Instagram w jednym kliknięciu

**Claude Reels** to rozszerzenie do aplikacji **Claude Desktop**. Opisujesz zwykłymi słowami, jakiej rolki
potrzebujesz, i wskazujesz zdjęcia albo adres strony. Gotowy film MP4 (pionowy 1080×1920) pojawia się
w rozmowie razem z przyciskiem **„Zapisz film”** i opisami na Facebooka i Instagrama do skopiowania.

Nie potrzebujesz terminala, programowania ani dodatkowych programów.

*English version below.*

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
a potem **„Uruchom mimo to”**. To jednorazowy krok przy pobieraniu.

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
Program sam wybiera najlepsze fragmenty, kadruje je do pionu bez rozciągania (poziome nagrania pokazuje w całości na rozmytym tle
albo płynnie przesuwa kadr), łączy je ze zdjęciami, dodaje napisy, logo i muzykę, a oryginalny dźwięk zostawia tam, gdzie ma sens.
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
| Pierwsza rolka | Pobieranie składników (ok. 100 MB) | Nic, poczekaj 1–2 minuty |
| Firmy z ograniczeniami | Administrator może zablokować instalowanie własnych rozszerzeń w Claude (lista dozwolonych rozszerzeń) | Poproś administratora o dodanie rozszerzenia |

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

# Claude Reels: Facebook & Instagram Reels in one click (English)

**Claude Reels** is an extension for the **Claude Desktop** app. Describe the reel you want in plain words and pick
your photos or give a website address. A finished MP4 (vertical 1080×1920) appears in the chat with a
**"Save video"** button and Facebook and Instagram descriptions ready to copy. No terminal, coding or extra software.

## Install (once, about 2 minutes)

1. Download **Claude-Reels-Setup-x64.exe**: https://github.com/tomek-kowalski/reel-mcp/releases/latest/download/Claude-Reels-Setup-x64.exe
2. Run it and click **Install**.
3. Complete the confirmation in Claude Desktop if one appears.
4. Open Claude and describe the reel you want.
5. Pick your own photos and videos if you want to use them.

The installer checks for Claude Desktop (and offers to install it), adds the reel generator while keeping your
settings and other extensions, and restarts Claude. The installer is not code-signed yet, so Windows SmartScreen
may warn: choose **More info → Run anyway**.

*Advanced users:* the release also contains `claude-reels-…-win32-x64.mcpb`, a Desktop Extension package you can
install manually in Claude Desktop (Settings → Extensions → Advanced → Install Extension…). Do not install both.

## Make a reel

> Make a Facebook and Instagram reel promoting our new furniture. Use the attached photos.

Pick the photos in the normal "Open" window. Progress shows in the chat, and the finished video plays there.
Click **Save video**, and copy the descriptions with **Copy**. Videos are also kept in **Videos → Claude Reels**.

Changes in plain words: "make it shorter", "add our logo", "change the music", "show more product photos",
"make it more dynamic", "make a German version". Branding: "remember this logo and these colours as our company".

Your own videos (MP4, MOV/HEVC from phones, WebM, M4V, AVI, MKV; horizontal, vertical or square) are trimmed to their best moments, framed for vertical without stretching and mixed with photos, captions, logo and music. Original files are never changed or uploaded. Videos are assembled from your own materials (no AI-generated footage). Nothing is published automatically.
See the Polish table above for the system and permission prompts you may see.

---

## For developers

| Path | Purpose |
|---|---|
| `src/mcp/` | MCP server (stdio) started by Claude Desktop; tools and the MCP App resource |
| `src/ui/` | Chat view (MCP App): progress, preview, save, copy, change request |
| `src/creative/` | Brief schema (what Claude fills in), automatic planner, generated music |
| `src/assets/` | Format detection, conversion and resizing, website analysis and recording |
| `src/composition/` | Remotion compositions (scenes, primitives); prebuilt into `dist/remotion-bundle` |
| `src/render/` | Render pipeline with automatic recovery, outputs, descriptions |
| `src/validation/` | FFprobe and frame checks, layout checks (shared with the Claude Code plugin) |
| `src/brand/` | Brand profiles created from plain-language requests |
| `src/deps/` | Writable paths, browser download, native OS dialogs, logging |
| `src/jobs/` | Background queue, versions, progress, friendly errors |
| `src/tts/` | Optional providers (Windows speech; interfaces for others) |
| `src/publish/` | Hand-off for a separate publishing integration (Meta MCP); never publishes |

```bash
cd desktop
npm ci
npm run build                 # dist/: server, view, compositions, music, icon
npm run pack                  # releases/claude-reels-<version>-win32-x64.mcpb (--target all for every platform)
npm run installer             # releases/Claude-Reels-Setup-x64.exe (Inno Setup 6; bundles Node.js, browser, FFmpeg)
npm run check                 # typecheck, lint, unit tests
npm run test:integration      # real conversions and renders through the server
npm run test:e2e              # packed extension on a clean profile + full graphical workflow
```

Installer: Inno Setup (`installer/claude-reels.iss`), per-user, no admin rights. It bundles Node.js (official build, SHA-256 verified), Chrome Headless Shell (pinned by Remotion) and FFmpeg, and adds one `claude-reels` entry to `mcpServers` in `claude_desktop_config.json` (the documented way to add local MCP servers; all other settings preserved, backup kept) via `src/installer/configure.ts`, then restarts Claude Desktop. Claude Desktop offers no documented automatic way to install a `.mcpb` package, so the `.mcpb` remains an optional manual artifact.

Architecture decision: Claude Desktop runs local MCP servers packaged as Desktop Extensions (`.mcpb`) with its
own bundled Node.js, and renders MCP Apps (interactive HTML views) in the chat. That combination is the
officially supported way for a non-technical user to install with a double-click and get a graphical result.
Claude Code plugins (the `plugins/reels` folder of this repository) need the terminal-based Claude Code.
The extension has to stay local because rendering needs the computer's CPU, a headless browser and FFmpeg.
