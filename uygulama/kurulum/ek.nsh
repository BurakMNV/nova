; Kısayollar elle kurulur: kaynaktan kurulmuş başka bir Nova'nın kısayolu varsa üzerine yazılmaz,
; kaldırırken de yalnız bu kurulumun koyduğu kısayol silinir.
!macro novaKisayol yol ad
  ${ifNot} ${FileExists} "${yol}\Nova.lnk"
    CreateShortCut "${yol}\Nova.lnk" "$appExe" "" "$appExe" 0 "" "" "Nova - Personal AI Assistant"
    WinShell::SetLnkAUMI "${yol}\Nova.lnk" "${APP_ID}"
    WriteRegStr HKCU "Software\Nova" "${ad}" "1"
  ${endIf}
!macroend

!macro novaKisayolSil yol ad
  ReadRegStr $R9 HKCU "Software\Nova" "${ad}"
  ${if} $R9 == "1"
    WinShell::UninstShortcut "${yol}\Nova.lnk"
    Delete "${yol}\Nova.lnk"
  ${endIf}
!macroend

!macro customInstall
  !insertmacro novaKisayol "$DESKTOP" "Desktop"
  !insertmacro novaKisayol "$SMPROGRAMS" "StartMenu"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    !insertmacro novaKisayolSil "$DESKTOP" "Desktop"
    !insertmacro novaKisayolSil "$SMPROGRAMS" "StartMenu"
    DeleteRegKey HKCU "Software\Nova"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  ${endIf}
!macroend
