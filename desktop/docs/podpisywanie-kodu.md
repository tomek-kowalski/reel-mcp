# Podpisywanie kodu (Authenticode) instalatora Claude Reels

Ten dokument opisuje, jak instalator `Claude-Reels-Setup-x64.exe` i pliki wykonywalne, które instaluje,
są podpisywane cyfrowo, czego potrzeba od wydawcy, żeby włączyć podpisywanie w wydaniach, oraz czego
podpis **nie** załatwia.

## Stan obecny

- Wydanie `desktop-v0.2.0` jest **niepodpisane**. `Get-AuthenticodeSignature` zwraca `NotSigned` dla
  instalatora. Niepodpisane są też dołączone `ffmpeg.exe`, `ffprobe.exe`, `remotion.exe`,
  `chrome-headless-shell.exe` i biblioteki DLL. `node.exe` ma własny, ważny podpis OpenJS Foundation.
- Dlatego Windows SmartScreen pokazuje „System Windows ochronił ten komputer” z wydawcą „Nieznany”.
- Kod pipeline'u podpisywania jest gotowy i testowany w CI na certyfikacie testowym (patrz niżej).
  Do podpisywania wydań brakuje wyłącznie **konta i tożsamości wydawcy** opisanych w punkcie
  „Czego potrzeba od wydawcy”. Tego nie da się zrobić w repozytorium.

## Co robi pipeline (zaimplementowane)

| Krok | Gdzie |
| --- | --- |
| Podpisuje każdy niepodpisany `.exe`/`.dll` w pakiecie instalatora i w paczce `.mcpb` dla Windows (podpisy innych wydawców, np. `node.exe`, zostają) | `build/signing.ts`, `build/installer.ts`, `build/pack.ts` |
| Podpisuje Setup i deinstalator (`unins000.exe`) przez dyrektywę `SignTool` Inno Setup | `installer/claude-reels.iss`, `build/sign-file.ts` |
| Skrót SHA-256 (`/fd SHA256`) i znacznik czasu RFC 3161 (`/tr … /td SHA256`) | `build/signing.ts` |
| Weryfikuje każdy podpis: obecny, zaufany łańcuch (w wydaniu), znacznik czasu, skrót SHA-256, oczekiwany wydawca | `verifyFiles()` w `build/signing.ts` |
| Zapisuje raport `releases/signing-report.json` | `build/installer.ts` |
| Liczy `SHA256SUMS.txt` **po** podpisaniu | `build/installer.ts` |
| Wydanie (`desktop-v*`) zatrzymuje się przed budowaniem, gdy podpisywanie nie jest skonfigurowane, i przed publikacją, gdy jakikolwiek podpis lub suma kontrolna jest niepoprawna | `.github/workflows/release-desktop.yml` |
| Certyfikat testowy (self-signed) jest odrzucany w trybie wydania | `signingConfig()`, test jednostkowy, CI |
| Uwierzytelnianie w Azure przez OIDC z GitHub Actions — bez haseł i certyfikatów w repozytorium ani w sekretach | `azure/login@v3`, `permissions: id-token: write` |
| Test całego pipeline'u w CI na jednorazowym certyfikacie, który istnieje tylko na maszynie CI; podpisany instalator przechodzi test instalacji end-to-end | job `signing-selftest` w `.github/workflows/desktop.yml` |

Dwie biblioteki Remotion, `msvcr100.dll` i `zlib1.dll`, mają format, którego Windows nie potrafi
podpisać (`SignerSign` zwraca „nie jest prawidłową aplikacją Win32”). Są wymienione w
`signing-report.json` jako `notSignable`. Pliki `.exe` muszą być podpisane zawsze; błąd przy
`.exe` przerywa budowanie.

Pliki `.mcpb` to archiwa ZIP: podpisane są pliki wykonywalne Windows wewnątrz, sam plik `.mcpb` nie
ma podpisu Authenticode.

### Tryby (`REELS_SIGNING_MODE`)

| Tryb | Do czego | Wymagane zmienne |
| --- | --- | --- |
| `none` (domyślny) | lokalne buildy testowe; wydanie odmawia | — |
| `artifact-signing` | **zalecany**: Microsoft Artifact Signing | `ARTIFACT_SIGNING_ENDPOINT`, `ARTIFACT_SIGNING_ACCOUNT`, `ARTIFACT_SIGNING_PROFILE` + logowanie do Azure |
| `azure-key-vault` | komercyjny certyfikat OV/EV w Azure Key Vault (HSM), podpis przez AzureSignTool 7.0.1 | `AZURE_KEY_VAULT_URL`, `AZURE_KEY_VAULT_CERTIFICATE` + logowanie do Azure |
| `certificate-store` | komercyjny certyfikat widoczny w magazynie Windows (np. przez narzędzie chmurowe/token CA) — do budowania na własnym komputerze | `SIGNING_CERT_SHA1` |
| `test-selfsigned` | wyłącznie test pipeline'u; nigdy w wydaniu | `SIGNING_CERT_SHA1` |

Wspólne: `REELS_SIGNING_SUBJECT` (oczekiwany wydawca, zalecane), `REELS_TIMESTAMP_URL` (domyślnie
`http://timestamp.acs.microsoft.com` dla Artifact Signing, `http://timestamp.digicert.com` dla
pozostałych), `REELS_REQUIRE_TRUSTED=1` (ustawiane przez workflow wydania).

## Czego potrzeba od wydawcy

Wybierz **jedną** z dwóch dróg. Obie wymagają zarejestrowanej działalności gospodarczej i obie są
płatne. Żadnej z nich nie da się założyć z repozytorium.

### Droga A (zalecana): Microsoft Artifact Signing

Stan na grudzień 2026 według dokumentacji Microsoft (sprawdź ją przed rozpoczęciem, bo usługa się
zmienia):

- Certyfikaty Public Trust są dostępne dla **organizacji** z UE (w tym z Polski). **Osoby fizyczne**
  (indywidualni deweloperzy) mogą je uzyskać tylko w USA i Kanadzie. Nie mam potwierdzenia, czy
  jednoosobowa działalność gospodarcza (CEIDG) przechodzi weryfikację jako organizacja; rozstrzyga
  to Microsoft podczas walidacji tożsamości.
- Weryfikacja wymaga dokumentów firmy: dokumentu rejestrowego (np. odpis KRS lub wpis CEIDG) oraz
  potwierdzenia domeny (rejestracja domeny lub faktura), wystawionych w ciągu ostatnich 12 miesięcy.
  Podstawowy adres e-mail musi być w domenie firmy (nie Gmail/Outlook.com).
- Weryfikacja trwa od 1 do 30 dni roboczych.
- W certyfikacie (pole CN/O) pojawia się zweryfikowana nazwa prawna firmy. Tę nazwę zobaczy
  użytkownik jako wydawcę.
- Certyfikaty są krótkotrwałe (kilka dni) i odnawiane automatycznie; znacznik czasu sprawia, że
  podpisy pozostają ważne po ich wygaśnięciu. Nie ma certyfikatów EV.
- Opłata miesięczna za konto (plan Basic ma limit 5000 podpisów miesięcznie). Jedno wydanie
  Claude Reels to ok. 70 podpisów. Aktualną cenę sprawdź w cenniku Azure.

Kroki (w tej kolejności):

1. **Subskrypcja Azure** (konto Microsoft + karta płatnicza) z dostępem do Microsoft Entra ID.
2. W subskrypcji zarejestruj dostawcę zasobów `Microsoft.CodeSigning`
   (Subskrypcje → Dostawcy zasobów).
3. Utwórz **konto Artifact Signing** w regionie europejskim, np. West Europe (endpoint
   `https://weu.codesigning.azure.net/`) lub North Europe (`https://neu.codesigning.azure.net/`).
   Zanotuj nazwę konta i endpoint.
4. Nadaj sobie rolę **Artifact Signing Identity Verifier** na koncie i w portalu złóż
   **Identity validation** typu *Public*, jako organizacja, z dokumentami firmy. Poczekaj na
   status *Completed*.
5. Utwórz **profil certyfikatu** typu *Public Trust* powiązany z tą walidacją. Zanotuj nazwę profilu.
6. W Microsoft Entra ID utwórz **rejestrację aplikacji** (np. `reel-mcp-release-signing`) i dodaj
   **poświadczenie federacyjne** (Certificates & secrets → Federated credentials → GitHub Actions):
   - organizacja/właściciel: `tomek-kowalski`, repozytorium: `reel-mcp`
   - typ encji: **Environment**, nazwa: `release`
   - (wynikowy subject: `repo:tomek-kowalski/reel-mcp:environment:release`,
     issuer `https://token.actions.githubusercontent.com`, audience `api://AzureADTokenExchange`)

   Nie twórz sekretu klienta; OIDC go nie potrzebuje.
7. Na **profilu certyfikatu** nadaj tej aplikacji rolę **Artifact Signing Certificate Profile
   Signer** (najmniejsze potrzebne uprawnienie).
8. W GitHub (Settings → Environments) utwórz środowisko **`release`**. Zalecane: „Deployment
   branches and tags” ograniczone do `main` i tagów `desktop-v*`, opcjonalnie wymagany recenzent.
9. W GitHub (Settings → Secrets and variables → Actions → **Variables**; to nie są sekrety) dodaj:

   | Zmienna | Wartość |
   | --- | --- |
   | `REELS_SIGNING_MODE` | `artifact-signing` |
   | `AZURE_CLIENT_ID` | Application (client) ID z kroku 6 |
   | `AZURE_TENANT_ID` | Directory (tenant) ID |
   | `AZURE_SUBSCRIPTION_ID` | ID subskrypcji |
   | `ARTIFACT_SIGNING_ENDPOINT` | np. `https://weu.codesigning.azure.net/` |
   | `ARTIFACT_SIGNING_ACCOUNT` | nazwa konta z kroku 3 |
   | `ARTIFACT_SIGNING_PROFILE` | nazwa profilu z kroku 5 |
   | `REELS_SIGNING_SUBJECT` | uzupełnij po kroku 10 |

10. Uruchom ręcznie workflow **Release desktop extension** (Actions → Run workflow). To próba na
    sucho: wszystko jest budowane, podpisywane i weryfikowane, nic nie jest publikowane. Pobierz
    artefakt `signing-report`, skopiuj z niego pole `subject` instalatora do zmiennej
    `REELS_SIGNING_SUBJECT`. Od tej chwili podpis innego wydawcy zatrzyma wydanie.
11. Wydanie: podnieś wersję w `desktop/package.json` i wypchnij tag `desktop-vX.Y.Z`.

### Droga B: komercyjny certyfikat podpisu kodu (OV)

Od czerwca 2023 klucz prywatny certyfikatu do podpisywania kodu musi być w sprzętowym module HSM
(wymóg CA/Browser Forum). Plik `.pfx` w sekretach GitHub nie jest możliwy i nie byłby bezpieczny.
Ścieżka zgodna z tym pipeline'em:

1. Subskrypcja Azure i **Azure Key Vault w warstwie Premium** (klucze HSM) lub Managed HSM.
2. W Key Vault utwórz certyfikat z CSR: wystawca „nieznany/niezintegrowany” lub zintegrowany CA,
   typ klucza **RSA-HSM** (np. 3072 bity), klucz **nieeksportowalny**. Pobierz CSR.
3. Kup certyfikat **OV Code Signing** u CA, które akceptuje klucz w Azure Key Vault (np. DigiCert,
   GlobalSign, Sectigo, SSL.com — sprawdź ofertę konkretnego CA), przejdź weryfikację firmy
   (dokument rejestrowy, często weryfikacja telefoniczna), prześlij CSR i scal wystawiony
   certyfikat w Key Vault. Certyfikat EV nie jest potrzebny: według Microsoft certyfikaty EV nie
   omijają już SmartScreen.
4. Rejestracja aplikacji + poświadczenie federacyjne jak w drodze A (kroki 6, 8).
5. Nadaj aplikacji na Key Vault role **Key Vault Crypto User** i **Key Vault Certificate User**
   (Key Vault w trybie RBAC).
6. Zmienne GitHub: `REELS_SIGNING_MODE=azure-key-vault`, `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`,
   `AZURE_SUBSCRIPTION_ID`, `AZURE_KEY_VAULT_URL` (np. `https://nazwa.vault.azure.net/`),
   `AZURE_KEY_VAULT_CERTIFICATE` (nazwa certyfikatu), `REELS_SIGNING_SUBJECT`.
7. Próba na sucho i wydanie jak w krokach 10–11 drogi A.

Jeśli CA wydaje certyfikat wyłącznie w swojej chmurze lub na tokenie USB (np. narzędzie, które
udostępnia certyfikat w magazynie Windows), można podpisać build lokalnie trybem
`certificate-store` (patrz niżej). Workflow wydania w GitHub nie obsługuje tego wariantu bez
dodatkowej, specyficznej dla CA konfiguracji.

Ścieżka B (Key Vault + AzureSignTool) jest zaimplementowana, ale nie została uruchomiona na
prawdziwym certyfikacie, bo go nie ma. Pierwsza próba na sucho z kroku 10 to sprawdzi.

## SmartScreen: czego podpis nie gwarantuje

- Podpis **nie gwarantuje**, że ostrzeżenie SmartScreen natychmiast zniknie. SmartScreen ocenia
  reputację wydawcy i pliku. Nowy wydawca lub nowy plik może nadal wywoływać ostrzeżenie, dopóki nie
  zbierze reputacji (zwykle przez pobrania i instalacje w czasie; Microsoft nie podaje stałego progu).
- Po podpisaniu ostrzeżenie pokazuje nazwę firmy zamiast „Nieznany wydawca”, a pliki mają
  sprawdzalne pochodzenie i integralność.
- Reputacja jest budowana dla tożsamości wydawcy, dlatego warto nie zmieniać tożsamości/certyfikatu
  bez potrzeby.
- Fałszywe zgłoszenie można przekazać do analizy przez oficjalny formularz Microsoft
  (https://www.microsoft.com/wdsi/filesubmission). To nie jest obejście zabezpieczeń.
- Instrukcja dla użytkowników „Więcej informacji → Uruchom mimo to” zostaje w README, dopóki
  ostrzeżenie może się pojawiać.

## Lokalne budowanie podpisanego instalatora

Wymagane: Windows SDK (`signtool.exe`) i .NET 8 (dla Artifact Signing), Inno Setup 6.

```powershell
# Artifact Signing (po "az login" na koncie z rolą Certificate Profile Signer)
$env:REELS_SIGNING_MODE = 'artifact-signing'
$env:ARTIFACT_SIGNING_ENDPOINT = 'https://weu.codesigning.azure.net/'
$env:ARTIFACT_SIGNING_ACCOUNT = '<konto>'
$env:ARTIFACT_SIGNING_PROFILE = '<profil>'
$env:REELS_REQUIRE_TRUSTED = '1'
npm run build; node build/pack.ts --target win32-x64; npm run installer
```

```powershell
# Certyfikat komercyjny w magazynie Windows (token/narzędzie CA)
$env:REELS_SIGNING_MODE = 'certificate-store'
$env:SIGNING_CERT_SHA1 = '<odcisk palca certyfikatu>'
$env:REELS_REQUIRE_TRUSTED = '1'
npm run installer
```

Bez `REELS_SIGNING_MODE` powstaje niepodpisany instalator testowy (z ostrzeżeniem w konsoli).

## Sprawdzenie podpisu przez użytkownika

Prawy przycisk na `Claude-Reels-Setup-x64.exe` → Właściwości → Podpisy cyfrowe, albo:

```powershell
Get-AuthenticodeSignature .\Claude-Reels-Setup-x64.exe | Format-List Status, SignerCertificate, TimeStamperCertificate
(Get-FileHash .\Claude-Reels-Setup-x64.exe -Algorithm SHA256).Hash   # porównaj z SHA256SUMS.txt
```
