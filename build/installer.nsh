; TinyShot NSIS customizations (nsis.include).
; Adds a "screens folder" page after the install-directory page, then
; seeds userData/settings.json with the chosen folder on every install
; (the page choice wins; a stale settings.json must not survive).
; The page is prefilled from an existing install's settings.json
; (Q80), so a reinstall keeps the same screens folder.
!include nsDialogs.nsh
!include LogicLib.nsh
!include StrFunc.nsh

!ifndef BUILD_UNINSTALLER
!insertmacro FUNCTION_STRING_StrStr
!insertmacro FUNCTION_STRING_StrRep
Var screensFolder
Var screensFolderDialog
Var screensFolderText
Var screensFolderBrowse

; StrRep / StrStr come from StrFunc.nsh (same call signatures as the
; local StrRep this replaced).

; Read one settings.json (path pushed on the stack) and push its
; "targetFolder" value (JSON backslashes un-doubled), or "" if the file
; is missing or has no usable targetFolder. Only the pretty-printed
; form written by saveSettings / WriteSeedSettings is parsed.
Function ReadTargetFolderFrom
  Pop $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $4 ""
  FileOpen $0 $0 r
  IfErrors rtfd_done
  rtfd_loop:
    FileRead $0 $1
    IfErrors rtfd_close
    !insertmacro FUNCTION_STRING_StrStr_Call $2 $1 '"targetFolder"'
    ${If} $2 == ""
      Goto rtfd_loop
    ${EndIf}
    !insertmacro FUNCTION_STRING_StrStr_Call $3 $2 '": "'
    ${If} $3 == ""
      !insertmacro FUNCTION_STRING_StrStr_Call $3 $2 '":"'
      ${If} $3 == ""
        Goto rtfd_loop
      ${EndIf}
      StrCpy $3 $3 "" 2
    ${Else}
      StrCpy $3 $3 "" 3
    ${EndIf}
    ; Skip the value's opening quote; extraction stops at the closing one.
    StrCpy $3 $3 "" 1
    StrCpy $4 ""
    StrCpy $5 0
    StrLen $6 $3
  rtfd_extract:
    StrCmp $5 $6 rtfd_found
    StrCpy $7 $3 1 $5
    StrCmp $7 '"' rtfd_found
    StrCpy $4 $4$7
    IntOp $5 $5 + 1
    Goto rtfd_extract
  rtfd_found:
    ${If} $4 != ""
      !insertmacro FUNCTION_STRING_StrRep_Call $4 $4 '\\' '\'
    ${EndIf}
  rtfd_close:
    FileClose $0
  rtfd_done:
    ; $0 holds the path/handle by now, so stash the result there
    ; before restoring $1-$7 (pushing $4 after the pops would
    ; return its original, pre-function value).
    StrCpy $0 $4
    Pop $7
    Pop $6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Push $0
FunctionEnd

; Reuse the screens folder of an existing install: first non-empty
; targetFolder from %APPDATA%\TinyShot\settings.json, then
; %ProgramData%\TinyShot\settings.json. No-op if already set.
Function LoadExistingScreensFolder
  ${If} $screensFolder == ""
    Push "$APPDATA\TinyShot\settings.json"
    Call ReadTargetFolderFrom
    Pop $screensFolder
  ${EndIf}
  ${If} $screensFolder == ""
    ReadEnvStr $0 "ProgramData"
    Push "$0\TinyShot\settings.json"
    Call ReadTargetFolderFrom
    Pop $screensFolder
  ${EndIf}
FunctionEnd

Function ScreensFolderCreate
  Call LoadExistingScreensFolder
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
  ; FileWrite/CreateDirectory UnEscape their string arguments at runtime:
  ; a single \t in the value becomes a literal tab, \n a newline, etc.
  ; Double every backslash now, so UnEscape collapses \\ back to \ and
  ; leaves \t alone (NSIS Wiki: StrRep).
  !insertmacro FUNCTION_STRING_StrRep_Call $screensFolder $screensFolder '\' '\\'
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
  ; Silent install: no page ran, so reuse an existing install's folder
  ; before falling back to the default.
  ${If} $screensFolder == ""
    Call LoadExistingScreensFolder
    ${If} $screensFolder == ""
      StrCpy $screensFolder "$PROFILE\Pictures\Screenshots"
    ${EndIf}
    ; Double the backslashes for FileWrite/CreateDirectory UnEscape
    ; (the page path already did this in ScreensFolderLeave).
    !insertmacro FUNCTION_STRING_StrRep_Call $screensFolder $screensFolder '\' '\\'
  ${EndIf}
  CreateDirectory "$screensFolder"
  ; userData is %APPDATA%\TinyShot per-user and %PROGRAMDATA%\TinyShot
  ; per-machine; seed both, always (the page choice wins on every install:
  ; a stale settings.json from a dev run used to survive and the app
  ; kept reading its Pictures\Screenshots default).
  CreateDirectory "$APPDATA\TinyShot"
  !insertmacro WriteSeedSettings "$APPDATA\TinyShot\settings.json"
  ReadEnvStr $0 "ProgramData"
  CreateDirectory "$0\TinyShot"
  !insertmacro WriteSeedSettings "$0\TinyShot\settings.json"
!macroend
