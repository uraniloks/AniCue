[Setup]
AppId=AniCue2.Desktop
AppName=AniCue
AppVersion=2.1.5
DefaultDirName={autopf}\AniCue
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog commandline
Uninstallable=not PortableUpdate
CreateUninstallRegKey=not PortableUpdate
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
SetupIconFile=app.ico
UninstallDisplayIcon={app}\AniCue.exe
OutputDir=dist
OutputBaseFilename=AniCue-Setup
Compression=lzma2/fast
WizardStyle=modern
[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
[Tasks]
Name: desktopicon; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked
[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
Source: "MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy
[Icons]
Name: "{autoprograms}\AniCue"; Filename: "{app}\AniCue.exe"; Check: not PortableUpdate
Name: "{autodesktop}\AniCue"; Filename: "{app}\AniCue.exe"; Tasks: desktopicon; Check: not PortableUpdate
[Run]
Filename: "{app}\AniCue.exe"; Description: "{cm:LaunchProgram,AniCue}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\AniCue.exe"; WorkingDir: "{app}"; Flags: nowait runasoriginaluser; Check: ManagedUpdate
[Code]
function ManagedUpdate: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:ANICUEUPDATE|0}') = '1');
end;

function PortableUpdate: Boolean;
begin
  Result := ManagedUpdate and (ExpandConstant('{param:ANICUEPORTABLE|0}') = '1');
end;

function HasRuntime(Root: Integer): Boolean;
var V: String;
begin
  Result := RegQueryStringValue(Root, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
    Folder: String;
begin
  Result := '';
  if ManagedUpdate then
  begin
    Folder := AddBackslash(ExpandConstant('{app}'));
    if (CompareText(Folder, AddBackslash(ExpandConstant('{param:DIR|}'))) <> 0) or
        not FileExists(Folder + 'AniCue.exe') or not FileExists(Folder + 'WebView2Loader.dll') or
        (PortableUpdate and (FileExists(Folder + 'unins000.dat') or FileExists(Folder + 'unins000.exe'))) then
    begin
      Result := 'Не найдена папка обновляемой копии AniCue.';
      Exit;
    end;
  end;
  if HasRuntime(HKLM32) or ((not IsAdminInstallMode) and HasRuntime(HKCU32)) then exit;
  ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
  Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if HasRuntime(HKLM32) or ((not IsAdminInstallMode) and HasRuntime(HKCU32)) then exit;
  if ActiveLanguage = 'ru' then
    Result := 'Не удалось установить Microsoft Edge WebView2. Проверь подключение к интернету и повтори установку.'
  else
    Result := 'Microsoft Edge WebView2 installation failed. Check your internet connection and retry.';
end;
