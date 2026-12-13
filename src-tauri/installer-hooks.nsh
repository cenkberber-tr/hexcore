; Hexcore keeps all of its data in "$INSTDIR\data" (see src/paths.rs).
; Updates and a normal uninstall leave that folder alone, so settings and saved
; accounts survive. When "Delete application data" is ticked in the uninstaller,
; remove it too, then the (now empty) install folder.
!macro NSIS_HOOK_POSTUNINSTALL
  ; "Start with Windows" is a shortcut in the Startup folder (src/startup.rs). A real
  ; uninstall removes it; an update keeps it (the app rewrites it on its next start).
  ${If} $UpdateMode <> 1
    Delete "$SMSTARTUP\Hexcore.lnk"
  ${EndIf}
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    RmDir /r "$INSTDIR\data"
    RMDir "$INSTDIR"
  ${EndIf}
!macroend
