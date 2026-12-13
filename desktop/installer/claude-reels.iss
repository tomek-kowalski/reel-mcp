; Claude Reels — Windows installer (Inno Setup 6)
; Built by build/installer.ts:  ISCC /DAppVersion=x.y.z /DStageDir=<stage> installer\claude-reels.iss
;
; Integration uses the documented mechanism for local MCP servers in Claude Desktop: one
; "claude-reels" entry in claude_desktop_config.json (all other settings are preserved), then a
; restart of Claude Desktop. The work is done by configure.mjs with the bundled Node.js runtime.

#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef StageDir
  #define StageDir "..\stage\installer"
#endif

[Setup]
AppId={{6F3C9A52-8E1B-4C7D-9A2F-C1A5E0B7D4F8}
AppName=Claude Reels
AppVersion={#AppVersion}
AppVerName=Claude Reels {#AppVersion}
AppPublisher=ForeachURL
AppPublisherURL=https://github.com/tomek-kowalski/reel-mcp
AppSupportURL=https://github.com/tomek-kowalski/reel-mcp/issues
AppUpdatesURL=https://github.com/tomek-kowalski/reel-mcp/releases/latest
DefaultDirName={localappdata}\Programs\ClaudeReels
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableWelcomePage=yes
DisableReadyMemo=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputBaseFilename=Claude-Reels-Setup-x64
SetupIconFile={#StageDir}\icon.ico
UninstallDisplayIcon={app}\icon.ico
UninstallDisplayName=Claude Reels
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
WizardSizePercent=110
ShowLanguageDialog=no
LanguageDetectionMethod=uilanguage
CloseApplications=no
RestartApplications=no
SetupLogging=yes
#ifdef SignTool
; Setup, the uninstaller and Setup's temporary copies are signed by the configured provider
; (build/signing.ts; SHA-256 with RFC 3161 timestamp).
SignTool=reels
SignedUninstaller=yes
#endif
VersionInfoVersion={#AppVersion}
VersionInfoDescription=Claude Reels Setup

[Languages]
Name: "pl"; MessagesFile: "compiler:Languages\Polish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Messages]
pl.ReadyLabel1=Instalator doda generator rolek do aplikacji Claude Desktop.
en.ReadyLabel1=Setup will add the reel generator to the Claude Desktop app.
de.ReadyLabel1=Das Setup fügt den Reel-Generator zur Claude-Desktop-App hinzu.
pl.ReadyLabel2a=Kliknij „Zainstaluj”, aby rozpocząć.
en.ReadyLabel2a=Click Install to continue.
de.ReadyLabel2a=Klicke auf „Installieren“, um fortzufahren.

[CustomMessages]
pl.ClaudeMissingTitle=Potrzebny jest Claude Desktop
en.ClaudeMissingTitle=Claude Desktop is required
de.ClaudeMissingTitle=Claude Desktop wird benötigt
pl.ClaudeMissingText=Do korzystania z generatora rolek wymagany jest Claude Desktop.
en.ClaudeMissingText=Claude Desktop is required to use the reel generator.
de.ClaudeMissingText=Für den Reel-Generator wird Claude Desktop benötigt.
pl.ClaudeMissingHint=Kliknij przycisk poniżej, zainstaluj Claude Desktop i zaloguj się. Instalator sam wykryje Claude i przejdzie dalej.
en.ClaudeMissingHint=Click the button below, install Claude Desktop and sign in. This setup detects it and continues automatically.
de.ClaudeMissingHint=Klicke unten, installiere Claude Desktop und melde dich an. Das Setup erkennt es und fährt automatisch fort.
pl.InstallClaude=Zainstaluj Claude Desktop
en.InstallClaude=Install Claude Desktop
de.InstallClaude=Claude Desktop installieren
pl.ClaudeTooOld=Twoja wersja Claude Desktop jest zbyt stara. Zaktualizuj Claude (Pomoc → Sprawdź aktualizacje) albo pobierz najnowszą wersję.
en.ClaudeTooOld=Your Claude Desktop is too old. Update Claude (Help → Check for Updates) or download the latest version.
de.ClaudeTooOld=Deine Claude-Desktop-Version ist zu alt. Aktualisiere Claude (Hilfe → Nach Updates suchen) oder lade die neueste Version.
pl.ClaudePolicy=Administrator tego komputera wyłączył dodawanie lokalnych narzędzi do Claude Desktop. Poproś administratora o zgodę.
en.ClaudePolicy=An administrator has turned off local tools in Claude Desktop on this computer. Ask your administrator.
de.ClaudePolicy=Ein Administrator hat lokale Tools in Claude Desktop auf diesem Computer deaktiviert. Wende dich an deinen Administrator.
pl.Waiting=Czekam na Claude Desktop…
en.Waiting=Waiting for Claude Desktop…
de.Waiting=Warte auf Claude Desktop…
pl.Found=Claude Desktop jest zainstalowany. Możesz kontynuować.
en.Found=Claude Desktop is installed. You can continue.
de.Found=Claude Desktop ist installiert. Du kannst fortfahren.
pl.Configuring=Dodaję generator rolek do Claude Desktop…
en.Configuring=Adding the reel generator to Claude Desktop…
de.Configuring=Ich füge den Reel-Generator zu Claude Desktop hinzu…
pl.Verifying=Sprawdzam instalację…
en.Verifying=Checking the installation…
de.Verifying=Ich prüfe die Installation…
pl.ConfigBroken=Nie udało się dodać generatora do Claude Desktop, bo plik ustawień Claude jest uszkodzony. Otwórz Claude → Ustawienia → Developer → „Edit Config”, popraw lub usuń plik i uruchom instalator ponownie.
en.ConfigBroken=The reel generator could not be added because Claude's settings file is damaged. Open Claude → Settings → Developer → Edit Config, fix or delete the file, then run this setup again.
de.ConfigBroken=Der Reel-Generator konnte nicht hinzugefügt werden, weil die Einstellungsdatei von Claude beschädigt ist. Öffne Claude → Einstellungen → Entwickler → „Edit Config“, korrigiere oder lösche die Datei und starte das Setup erneut.
pl.InstallFailed=Instalacja nie powiodła się. Uruchom instalator ponownie; jeśli problem wróci, zgłoś go na stronie projektu.
en.InstallFailed=Installation failed. Run the setup again; if it happens again, report it on the project page.
de.InstallFailed=Die Installation ist fehlgeschlagen. Starte das Setup erneut; falls es wieder passiert, melde es auf der Projektseite.
pl.RestartClaude=Uruchom ponownie Claude Desktop (wymagane, aby włączyć generator rolek)
en.RestartClaude=Restart Claude Desktop now (required to enable the reel generator)
de.RestartClaude=Claude Desktop jetzt neu starten (nötig, um den Reel-Generator zu aktivieren)
pl.StartClaude=Uruchom Claude Desktop
en.StartClaude=Start Claude Desktop
de.StartClaude=Claude Desktop starten
pl.DoneText=Gotowe! Otwórz Claude i napisz na przykład: „Przygotuj rolkę promującą nasze nowe produkty”. Jeśli Claude zapyta o zgodę na użycie narzędzia, wybierz „Zezwól zawsze”.
en.DoneText=Done! Open Claude and write e.g. "Make a reel promoting our new products". If Claude asks for permission to use the tool, choose "Always allow".
de.DoneText=Fertig! Öffne Claude und schreibe z. B. „Erstelle ein Reel für unsere neuen Produkte“. Wenn Claude um Erlaubnis fragt, wähle „Immer erlauben“.
pl.KeptData=Claude Reels został usunięty. Twoje filmy (folder Wideo\Claude Reels) i zapisane logo firmy zostały zachowane.
en.KeptData=Claude Reels was removed. Your videos (Videos\Claude Reels) and saved company branding were kept.
de.KeptData=Claude Reels wurde entfernt. Deine Videos (Videos\Claude Reels) und die gespeicherte Firmen-Identität wurden behalten.

[Files]
; Tools used during setup before files are installed (detection, configuration).
Source: "{#StageDir}\runtime\node.exe"; Flags: dontcopy
Source: "{#StageDir}\app\dist\installer\configure.mjs"; Flags: dontcopy
; Application, pinned runtime and browser.
Source: "{#StageDir}\app\*"; DestDir: "{app}\app"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#StageDir}\runtime\*"; DestDir: "{app}\runtime"; Flags: recursesubdirs ignoreversion
Source: "{#StageDir}\browser\*"; DestDir: "{app}\browser"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#StageDir}\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion
Source: "{#StageDir}\icon.ico"; DestDir: "{app}"; Flags: ignoreversion

[InstallDelete]
; Updates replace the application completely (user data lives elsewhere and is untouched).
Type: filesandordirs; Name: "{app}\app"
Type: filesandordirs; Name: "{app}\browser"

[UninstallRun]
Filename: "{app}\runtime\node.exe"; Parameters: """{app}\app\dist\installer\configure.mjs"" uninstall --app ""{app}"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveClaudeIntegration"

[UninstallDelete]
Type: files; Name: "{app}\integration.json"

[Code]
const
  POLL_MS = 3000;

var
  MissingPage: TWizardPage;
  MissingText, MissingHint, StatusLabel: TNewStaticText;
  InstallClaudeButton: TNewButton;
  TimerId: LongWord;
  DetectCode: String;
  ClaudeRunning: Boolean;
  ConfigureOk: Boolean;
  ConfigWritten: Boolean;
  Completed: Boolean;

function SetTimer(hWnd: LongWord; nIDEvent, uElapse: LongWord; lpTimerFunc: LongWord): LongWord;
  external 'SetTimer@user32.dll stdcall';
function KillTimer(hWnd: LongWord; uIDEvent: LongWord): BOOL;
  external 'KillTimer@user32.dll stdcall';

function JsonCode(const Json: String): String;
var P: Integer; S: String;
begin
  Result := '';
  P := Pos('"code": "', Json);
  if P > 0 then
  begin
    S := Copy(Json, P + 9, 40);
    Result := Copy(S, 1, Pos('"', S) - 1);
  end;
end;

{ Runs the configure helper (bundled Node.js); returns its JSON output. }
function RunConfigure(const Args: String; FromApp: Boolean): String;
var Node, Script, OutFile, AppArg: String; Code: Integer; Json: AnsiString;
begin
  if FromApp then
  begin
    Node := ExpandConstant('{app}\runtime\node.exe');
    Script := ExpandConstant('{app}\app\dist\installer\configure.mjs');
  end else begin
    Node := ExpandConstant('{tmp}\node.exe');
    Script := ExpandConstant('{tmp}\configure.mjs');
  end;
  OutFile := ExpandConstant('{tmp}\configure-result.json');
  DeleteFile(OutFile);
  { The install folder is unknown during detection (before the wizard starts). }
  if Args = 'detect' then AppArg := '' else AppArg := ' --app "' + ExpandConstant('{app}') + '"';
  Exec(Node, '"' + Script + '" ' + Args + AppArg + ' --out "' + OutFile + '"', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if LoadStringFromFile(OutFile, Json) then Result := String(Json) else Result := '';
  Log('configure ' + Args + ' (exit ' + IntToStr(Code) + '): ' + Result);
end;

procedure Detect();
var Json: String;
begin
  Json := RunConfigure('detect', False);
  DetectCode := JsonCode(Json);
  ClaudeRunning := Pos('"running": true', Json) > 0;
end;

procedure UpdateMissingPage();
begin
  if DetectCode = 'ok' then
  begin
    StatusLabel.Caption := CustomMessage('Found');
    WizardForm.NextButton.Enabled := True;
    InstallClaudeButton.Visible := False;
  end else begin
    WizardForm.NextButton.Enabled := False;
    InstallClaudeButton.Visible := DetectCode <> 'policy';
    if DetectCode = 'claude-too-old' then MissingText.Caption := CustomMessage('ClaudeTooOld')
    else if DetectCode = 'policy' then MissingText.Caption := CustomMessage('ClaudePolicy')
    else MissingText.Caption := CustomMessage('ClaudeMissingText');
    StatusLabel.Caption := CustomMessage('Waiting');
  end;
end;

procedure PollTimer(hWnd: LongWord; uMsg: LongWord; idEvent: LongWord; dwTime: LongWord);
begin
  if (WizardForm.CurPageID <> MissingPage.ID) then Exit;
  Detect();
  UpdateMissingPage();
  if DetectCode = 'ok' then
  begin
    KillTimer(0, TimerId);
    TimerId := 0;
    WizardForm.NextButton.OnClick(WizardForm.NextButton);
  end;
end;

procedure InstallClaudeClick(Sender: TObject);
var Code: Integer;
begin
  { Official Claude Desktop download page. }
  ShellExec('open', 'https://claude.ai/download', '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

function InitializeSetup(): Boolean;
begin
  ExtractTemporaryFile('node.exe');
  ExtractTemporaryFile('configure.mjs');
  Detect();
  Result := True;
  if WizardSilent() and (DetectCode <> 'ok') then
  begin
    Log('Claude Desktop not ready: ' + DetectCode);
    SuppressibleMsgBox(CustomMessage('ClaudeMissingText'), mbError, MB_OK, IDOK);
    Result := False;
  end;
end;

procedure InitializeWizard();
begin
  MissingPage := CreateCustomPage(wpWelcome, CustomMessage('ClaudeMissingTitle'), '');
  MissingText := TNewStaticText.Create(MissingPage);
  MissingText.Parent := MissingPage.Surface;
  MissingText.WordWrap := True;
  MissingText.Width := MissingPage.SurfaceWidth;
  MissingText.Font.Size := 11;
  MissingText.Font.Style := [fsBold];
  MissingHint := TNewStaticText.Create(MissingPage);
  MissingHint.Parent := MissingPage.Surface;
  MissingHint.WordWrap := True;
  MissingHint.Width := MissingPage.SurfaceWidth;
  MissingHint.Top := ScaleY(48);
  MissingHint.Caption := CustomMessage('ClaudeMissingHint');
  InstallClaudeButton := TNewButton.Create(MissingPage);
  InstallClaudeButton.Parent := MissingPage.Surface;
  InstallClaudeButton.Caption := CustomMessage('InstallClaude');
  InstallClaudeButton.Top := ScaleY(100);
  InstallClaudeButton.Width := ScaleX(220);
  InstallClaudeButton.Height := ScaleY(32);
  InstallClaudeButton.OnClick := @InstallClaudeClick;
  StatusLabel := TNewStaticText.Create(MissingPage);
  StatusLabel.Parent := MissingPage.Surface;
  StatusLabel.Top := ScaleY(150);
  StatusLabel.Width := MissingPage.SurfaceWidth;
  UpdateMissingPage();
end;

function ShouldSkipPage(PageID: Integer): Boolean;
begin
  Result := (PageID = MissingPage.ID) and (DetectCode = 'ok');
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = MissingPage.ID then
  begin
    UpdateMissingPage();
    if TimerId = 0 then TimerId := SetTimer(0, 0, POLL_MS, CreateCallback(@PollTimer));
  end else if TimerId <> 0 then begin
    KillTimer(0, TimerId);
    TimerId := 0;
  end;
  if CurPageID = wpReady then WizardForm.NextButton.Caption := SetupMessage(msgButtonInstall);
  if CurPageID = wpFinished then WizardForm.FinishedLabel.Caption := CustomMessage('DoneText');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: String;
begin
  { Updates: stop a running Claude Reels server so its files can be replaced. }
  RunConfigure('stop-server', False);
  { Add the integration first: if Claude's settings cannot be updated, nothing gets installed. }
  WizardForm.PreparingLabel.Caption := CustomMessage('Configuring');
  Code := JsonCode(RunConfigure('install', False));
  ConfigWritten := Code = 'ok';
  if (Code = 'invalid-json') or (Code = 'not-object') then Result := CustomMessage('ConfigBroken')
  else if Code = 'claude-missing' then Result := CustomMessage('ClaudeMissingText')
  else if Code = 'policy' then Result := CustomMessage('ClaudePolicy')
  else if Code = 'claude-too-old' then Result := CustomMessage('ClaudeTooOld')
  else if Code <> 'ok' then Result := CustomMessage('InstallFailed')
  else Result := '';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var Json, Code: String;
begin
  if CurStep = ssPostInstall then
  begin
    { Record the config locations next to the app (used by the uninstaller), then check the server starts. }
    WizardForm.StatusLabel.Caption := CustomMessage('Verifying');
    Json := RunConfigure('install', True);
    if JsonCode(Json) = 'ok' then Json := RunConfigure('verify', True);
    Code := JsonCode(Json);
    ConfigureOk := Code = 'ok';
    if not ConfigureOk then
    begin
      { Roll back the integration so Claude does not try to start a broken server. }
      RunConfigure('uninstall', True);
      ConfigWritten := False;
      SuppressibleMsgBox(CustomMessage('InstallFailed') + #13#10 + ExpandConstant('{log}'), mbError, MB_OK, IDOK);
    end;
  end;
  if CurStep = ssDone then Completed := True;
end;

function LaunchDescription(Param: String): String;
begin
  if ClaudeRunning then Result := CustomMessage('RestartClaude') else Result := CustomMessage('StartClaude');
end;

function ShouldLaunch(): Boolean;
begin
  Result := ConfigureOk and (ExpandConstant('{param:NOLAUNCH|0}') = '0');
end;

procedure DeinitializeSetup();
begin
  { Cancelled or failed after the integration was added: remove it again. }
  if ConfigWritten and not Completed then RunConfigure('uninstall', False);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent() then
    MsgBox(CustomMessage('KeptData'), mbInformation, MB_OK);
end;

[Run]
Filename: "{app}\runtime\node.exe"; Parameters: """{app}\app\dist\installer\configure.mjs"" restart --app ""{app}"""; Description: "{code:LaunchDescription}"; Flags: postinstall runhidden nowait; Check: ShouldLaunch
