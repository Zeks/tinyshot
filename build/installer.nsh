; TinyShot NSIS customizations (nsis.include).
; Adds a "screens folder" page after the install-directory page, then
; seeds userData/settings.json with the chosen folder on every install
; (the page choice wins; a stale settings.json must not survive).
!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
Var screensFolder
Var screensFolderDialog
Var screensFolderText
Var screensFolderBrowse

; StrRep: replace all occurrences of a substring (NSIS Wiki, v4.0).
; Installer-only: the un. variant is omitted so the uninstaller build
; has no unreferenced function (warning 6010 is an error).
!define StrRep "!insertmacro StrRep"
!macro StrRep output string old new
  Push `${string}`
  Push `${old}`
  Push `${new}`
  Call StrRep
  Pop ${output}
!macroend
!macro Func_StrRep
  Function StrRep
    Exch $R2 ;new
    Exch 1
    Exch $R1 ;old
    Exch 2
    Exch $R0 ;string
    Push $R3
    Push $R4
    Push $R5
    Push $R6
    Push $R7
    Push $R8
    Push $R9
    StrCpy $R3 0
    StrLen $R4 $R1
    StrLen $R6 $R0
    StrLen $R9 $R2
    loop:
      StrCpy $R5 $R0 $R4 $R3
      StrCmp $R5 $R1 found
      StrCmp $R3 $R6 done
      IntOp $R3 $R3 + 1
      Goto loop
    found:
      StrCpy $R5 $R0 $R3
      IntOp $R8 $R3 + $R4
      StrCpy $R7 $R0 "" $R8
      StrCpy $R0 $R5$R2$R7
      StrLen $R6 $R0
      IntOp $R3 $R3 + $R9
      Goto loop
    done:
    Pop $R9
    Pop $R8
    Pop $R7
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Push $R0
    Push $R1
    Pop $R0
    Pop $R1
    Pop $R0
    Pop $R2
    Exch $R1
  FunctionEnd
!macroend
!insertmacro Func_StrRep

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
  ; FileWrite/CreateDirectory UnEscape their string arguments at runtime:
  ; a single \t in the value becomes a literal tab, \n a newline, etc.
  ; Double every backslash now, so UnEscape collapses \\ back to \ and
  ; leaves \t alone (NSIS Wiki: StrRep).
  ${StrRep} $screensFolder $screensFolder '\' '\\'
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
    ; silent install: no page ran, so double the backslashes here too
    ${StrRep} $screensFolder $screensFolder '\' '\\'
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
