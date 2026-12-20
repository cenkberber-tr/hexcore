; The page that asks whether Hexcore opens inside the client (ticked), and the step that does it.
Var AttachBox
Var AttachWanted

Function AttachPage
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  ${IfThen} $UpdateMode = 1 ${|} Abort ${|}
  !insertmacro MUI_HEADER_TEXT "$(attachTitle)" "$(attachSubtitle)"
  nsDialogs::Create 1018
  Pop $HxPage
  ${NSD_CreateLabel} 0 0 100% 34u "$(attachText)"
  Pop $0
  ${NSD_CreateCheckbox} 0 42u 12u 12u ""
  Pop $AttachBox
  ${If} $AttachWanted != "0"
    ${NSD_Check} $AttachBox
  ${EndIf}
  ${NSD_CreateLabel} 15u 43u -15u 12u "$(attachCheck)"
  Pop $0
  ${NSD_OnClick} $0 AttachLabelClick
  ${NSD_CreateLabel} 15u 58u -15u 60u "$(attachNote)"
  Pop $1
  ; Not shown yet, so not to be found as the page on show.
  Call HxControls
  SetCtlColors $1 ${HX_SOFT} ${HX_BG}
  nsDialogs::Show
FunctionEnd

; The words tick the box too.
Function AttachLabelClick
  Pop $0
  SendMessage $AttachBox ${BM_CLICK} 0 0
FunctionEnd

Function AttachLeave
  ${NSD_GetState} $AttachBox $AttachWanted
FunctionEnd

; At the end of the installation. An update or an unattended one leaves it to Hexcore itself.
!macro HxAttach
  ${If} $PassiveMode <> 1
  ${AndIf} $UpdateMode <> 1
  ${AndIfNot} ${Silent}
    ${If} $AttachWanted = 1
      DetailPrint "$(attaching)"
      ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --setup-attach' $0
      ${If} $0 = 0
        DetailPrint "$(attached)"
      ${Else}
        DetailPrint "$(attachFailed)"
        MessageBox MB_ICONINFORMATION "$(attachFailed)"
      ${EndIf}
    ${Else}
      ExecWait '"$INSTDIR\${MAINBINARYNAME}.exe" --setup-no-attach'
    ${EndIf}
  ${EndIf}
!macroend
