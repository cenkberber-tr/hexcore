; Hexcore's colours for the installer: dark navy, cream text, gold progress. Windows' own dark
; controls where it has them (1809 and later); elsewhere the buttons stay as they are.
!define HX_BG "010A13"
!define HX_TEXT "F0E6D2"
!define HX_SOFT "A09B8C"
!define HX_FIELD "0A1620"

!define MUI_ICON "${TAURIDIR}\icons\icon.ico"
!define MUI_UNICON "${TAURIDIR}\icons\icon.ico"
!define MUI_BGCOLOR "${HX_BG}"
!define MUI_TEXTCOLOR "${HX_TEXT}"
!define MUI_HEADERIMAGE_RIGHT
!define MUI_INSTFILESPAGE_COLORS "${HX_TEXT} ${HX_BG}"
!define MUI_INSTFILESPAGE_PROGRESSBAR "smooth"
!define MUI_CUSTOMFUNCTION_GUIINIT HxWindow
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.HxWindow

Var HxPage
Var HxChild
Var HxClass
Var HxStyle

; The same functions for the installer and (with "un.") the uninstaller.
!macro HxTheme un
  ; Paints every control of the window in $HxPage.
  Function ${un}HxControls
    SetCtlColors $HxPage ${HX_TEXT} ${HX_BG}
    System::Call 'user32::GetWindow(p $HxPage, i 5) p .s' ; GW_CHILD
    Pop $HxChild
    ${DoWhile} $HxChild <> 0
      System::Call 'user32::GetClassName(p $HxChild, t .s, i 64)'
      Pop $HxClass
      ${If} $HxClass == "Button"
        System::Call 'user32::GetWindowLong(p $HxChild, i -16) i .s'
        Pop $HxStyle
        IntOp $HxStyle $HxStyle & 0xF
        ${If} $HxStyle <= 1
          System::Call 'uxtheme::#133(p $HxChild, i 1)' ; AllowDarkModeForWindow
          System::Call 'uxtheme::SetWindowTheme(p $HxChild, w "DarkMode_Explorer", p 0)'
        ${Else}
          ; Check boxes, radio buttons and group boxes: unthemed, they take our text colour.
          System::Call 'uxtheme::SetWindowTheme(p $HxChild, w " ", w " ")'
          SetCtlColors $HxChild ${HX_TEXT} ${HX_BG}
        ${EndIf}
      ${ElseIf} $HxClass == "Edit"
        SetCtlColors $HxChild ${HX_TEXT} ${HX_FIELD}
      ${ElseIf} $HxClass == "msctls_progress32"
        System::Call 'uxtheme::SetWindowTheme(p $HxChild, w " ", w " ")'
        SendMessage $HxChild 0x409 0 0x6EAAC8 ; PBM_SETBARCOLOR, gold (blue-green-red)
        SendMessage $HxChild 0x2001 0 0x20160A ; PBM_SETBKCOLOR
      ${ElseIf} $HxClass == "Static"
        SetCtlColors $HxChild ${HX_TEXT} ${HX_BG}
      ${EndIf}
      System::Call 'user32::GetWindow(p $HxChild, i 2) p .s' ; GW_HWNDNEXT
      Pop $HxChild
    ${Loop}
    System::Call 'user32::InvalidateRect(p $HxPage, p 0, i 1)'
  FunctionEnd

  ; The window itself, once.
  Function ${un}HxWindow
    System::Call 'uxtheme::#135(i 2)' ; SetPreferredAppMode: dark
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)' ; dark title bar
    StrCpy $HxPage $HWNDPARENT
    Call ${un}HxControls
    ; The etched lines don't take colours.
    GetDlgItem $HxChild $HWNDPARENT 1035
    ShowWindow $HxChild 0
    GetDlgItem $HxChild $HWNDPARENT 1036
    ShowWindow $HxChild 0
    GetDlgItem $HxChild $HWNDPARENT 1045
    ShowWindow $HxChild 0
    GetDlgItem $HxChild $HWNDPARENT 1256
    ShowWindow $HxChild 0
    GetDlgItem $HxChild $HWNDPARENT 1028
    ShowWindow $HxChild 0
  FunctionEnd

  ; The page on show: each is a window of its own inside.
  Function ${un}HxPaint
    FindWindow $HxPage "#32770" "" $HWNDPARENT
    Call ${un}HxControls
  FunctionEnd
!macroend
!insertmacro HxTheme ""
!insertmacro HxTheme "un."
