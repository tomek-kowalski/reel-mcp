## Instalacja (Windows 10 / 11)

1. Pobierz plik **Claude-Reels-Setup-x64.exe** (poniżej, w sekcji Assets).
2. Uruchom instalator i kliknij **„Zainstaluj”**.
3. Wykonaj wymagane potwierdzenie w Claude Desktop, jeśli się pojawi.
4. Otwórz Claude i opisz rolkę, którą chcesz przygotować.
5. Wybierz własne zdjęcia i filmy, jeśli chcesz je wykorzystać.

Instalator nie jest jeszcze podpisany certyfikatem wydawcy – Windows może pokazać ostrzeżenie SmartScreen
(„System Windows ochronił ten komputer”). Kliknij „Więcej informacji” → „Uruchom mimo to”.

## Install (Windows 10 / 11)

1. Download **Claude-Reels-Setup-x64.exe** below (Assets).
2. Run it and click **Install**.
3. Complete the confirmation in Claude Desktop if one appears.
4. Open Claude and describe the reel you want.
5. Pick your own photos and videos if you want to use them.

The installer is not code-signed yet, so Windows SmartScreen may warn: choose "More info" → "Run anyway".

## What's new

- Windows installer (`Claude-Reels-Setup-x64.exe`): detects Claude Desktop (Microsoft Store/MSIX and classic installer), offers to install it if missing, adds the reel generator while keeping all other settings and extensions, verifies it and restarts Claude. Bundles Node.js, the rendering browser and FFmpeg — nothing else to install. Standard uninstaller; videos and brand profiles are kept.
- Your own videos as first-class material: MP4, MOV (incl. iPhone HEVC with rotation), WebM, M4V, AVI, MKV; horizontal, vertical, square; variable frame rate and HDR handled. Automatic editing picks the best fragments, frames them for vertical without stretching (crop, blurred background, brand background, pan), mixes them with photos, keeps original sound where useful with music ducking. Folder selection.
- No Windows Firewall prompt: local helper servers stay on this computer.

Advanced users: `claude-reels-…-win32-x64.mcpb` is a Desktop Extension package for manual installation in Claude Desktop (Settings → Extensions → Advanced). Do not install both. `SHA256SUMS.txt` contains checksums of all files.
