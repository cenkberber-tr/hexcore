; Hexcore keeps all of its data in "$INSTDIR\data" (see src/paths.rs).
; Updates and a normal uninstall leave that folder alone, so settings and saved
; accounts survive. When "Delete application data" is ticked in the uninstaller,
; remove it too, then the (now empty) install folder.
Var StillAttached

!macro NSIS_HOOK_POSTINSTALL
  ; The uninstaller speaks this language. Saved here, as an update or a silent installation
  ; doesn't, and an older version left English behind.
  WriteRegStr HKCU "${MANUPRODUCTKEY}" "Installer Language" $LANGUAGE
  !insertmacro HxAttach
!macroend

; Out of the client first, while Hexcore is still there to do it: the client can't start while
; Pengu is hooked in and its files are gone.
!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $StillAttached 0
  ${If} $UpdateMode <> 1
    ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --setup-remove' $StillAttached
    ${If} $StillAttached <> 0
    ${AndIfNot} ${Silent}
      MessageBox MB_ICONEXCLAMATION "$(removeFailed)"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; "Start with Windows" is a shortcut in the Startup folder (src/startup.rs). A real
  ; uninstall removes it; an update keeps it (the app rewrites it on its next start).
  ${If} $UpdateMode <> 1
    ; Only its own: a test build beside the real Hexcore leaves that one's shortcut.
    !insertmacro IsShortcutTarget "$SMSTARTUP\Hexcore.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      Delete "$SMSTARTUP\Hexcore.lnk"
    ${EndIf}
  ${EndIf}
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    ${If} $StillAttached = 0
      RmDir /r "$INSTDIR\data"
      RMDir "$INSTDIR"
    ${Else}
      ; Everything but Pengu, which the client still starts with.
      RmDir /r "$INSTDIR\data\accounts"
      RmDir /r "$INSTDIR\data\logs"
      RmDir /r "$INSTDIR\data\webview"
      RmDir /r "$INSTDIR\data\cache"
      Delete "$INSTDIR\data\*.*"
    ${EndIf}
  ${EndIf}
!macroend
