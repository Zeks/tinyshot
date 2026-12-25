; TinyShot NSIS customizations (nsis.include).
; Adds a "screens folder" page after the install-directory page, then
; seeds userData/settings.json with the chosen folder (only when no
; settings.json exists yet, so reinstalls/upgrades keep their settings).
!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
Var screensFolder
Var screensFolderDialog
Var screensFolderText
Var screensFolderBrowse
Function ScreensFolderCreate
  ${If} $screensFolder == ""
    StrCpy $screensFolder "$PROFILE\Pictures\Screenshots"
  ${EndIf}
  nsDialogs::Create 1018
  Pop $screensFolderDialog
  ${If} $screensFolderDialog == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 24u "Where should TinyShot keep your screenshots?"
  Pop $0
  ${NSD_CreateLabel} 0 24u 100% 24u "This is the folder captures are saved to. You can change it later in Settings."
  Pop $0
  ${NSD_CreateText} 0 56u 70% 12u $screensFolder
  Pop $screensFolderText
  ${NSD_CreateBrowseButton} 72% 56u 28% 12u "Browse..."
  Pop $screensFolderBrowse
  ${NSD_OnClick} $screensFolderBrowse BrowseScreensFolder
  nsDialogs::Show
FunctionEnd

Function BrowseScreensFolder
  nsDialogs::SelectFolderDialog "1" $screensFolder "Choose screens folder" "DIRECTORY"
  Pop $0
  ${If} $0 != error
    ${NSD_SetText} $screensFolderText $screensFolder
  ${EndIf}
FunctionEnd

Function ScreensFolderLeave
  ${NSD_GetText} $screensFolderText $screensFolder
  ${If} $screensFolder == ""
    StrCpy $screensFolder "$PROFILE\Pictures\Screenshots"
  ${EndIf}
FunctionEnd

!macro customPageAfterChangeDir
  Page custom ScreensFolderCreate ScreensFolderLeave
!macroend
!endif

!macro WriteSeedSettings settingsFile
  FileOpen $1 "${settingsFile}" w
  FileWrite $1 "{$\r$\n"
  FileWrite $1 '  "hotkey": "ctrl+printscreen",$\r$\n'
  FileWrite $1 '  "targetFolder": "$screensFolder",$\r$\n'
  FileWrite $1 '  "flowThumbSize": 120,$\r$\n'
  FileWrite $1 '  "captureWithCursor": true$\r$\n'
  FileWrite $1 "}$\r$\n"
  FileClose $1
!macroend

!macro customInstall
  ${If} $screensFolder == ""
    StrCpy $screensFolder "$PROFILE\Pictures\Screenshots"
  ${EndIf}
  CreateDirectory "$screensFolder"
  ; userData is %APPDATA%\TinyShot per-user and %PROGRAMDATA%\TinyShot
  ; per-machine; seed both, only where settings.json does not exist yet.
  ${IfNot} ${FileExists} "$APPDATA\TinyShot\settings.json"
    CreateDirectory "$APPDATA\TinyShot"
    !insertmacro WriteSeedSettings "$APPDATA\TinyShot\settings.json"
  ${EndIf}
  ReadEnvStr $0 "ProgramData"
  ${IfNot} ${FileExists} "$0\TinyShot\settings.json"
    CreateDirectory "$0\TinyShot"
    !insertmacro WriteSeedSettings "$0\TinyShot\settings.json"
  ${EndIf}
!macroend
