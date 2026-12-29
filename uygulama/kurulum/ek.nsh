; Nova çok adımlı NSIS kurulum sihirbazı (Türkçe / İngilizce, koyu kobalt tema, DPI-uyumlu).
; electron-builder (oneClick: false, perMachine: false, allowElevation: false) tarafından dahil edilir.

!define NOVA_KURULUM_DIR "${__FILEDIR__}"

!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "FileFunc.nsh"

!ifndef LVM_SETBKCOLOR
  !define LVM_SETBKCOLOR     0x1001
!endif
!ifndef LVM_SETTEXTCOLOR
  !define LVM_SETTEXTCOLOR   0x1024
!endif
!ifndef LVM_SETTEXTBKCOLOR
  !define LVM_SETTEXTBKCOLOR 0x1026
!endif
!ifndef DM_SETDEFID
  !define DM_SETDEFID        0x0401
!endif
!ifndef PBM_SETBARCOLOR
  !define PBM_SETBARCOLOR    0x0409
!endif
!ifndef PBM_SETBKCOLOR
  !define PBM_SETBKCOLOR     0x2001
!endif

; --- MUI2 arayüz sabitleri (MUI2.nsh yüklenmeden önce tanımlanmalı) ---
!ifndef BUILD_UNINSTALLER
  ManifestDPIAware true

  !ifdef MUI_BGCOLOR
    !undef MUI_BGCOLOR
  !endif
  !define MUI_BGCOLOR "040C1D"

  !ifdef MUI_TEXTCOLOR
    !undef MUI_TEXTCOLOR
  !endif
  !define MUI_TEXTCOLOR "EEF6FF"

  !ifdef MUI_INSTFILESPAGE_COLORS
    !undef MUI_INSTFILESPAGE_COLORS
  !endif
  !define MUI_INSTFILESPAGE_COLORS "EEF6FF 040C1D"

  !ifndef MUI_HEADERIMAGE
    !define MUI_HEADERIMAGE
  !endif
  !ifdef MUI_HEADERIMAGE_BITMAP
    !undef MUI_HEADERIMAGE_BITMAP
  !endif
  !define MUI_HEADERIMAGE_BITMAP "${NOVA_KURULUM_DIR}\header.bmp"
  !ifdef MUI_HEADERIMAGE_BITMAP_STRETCH
    !undef MUI_HEADERIMAGE_BITMAP_STRETCH
  !endif
  !define MUI_HEADERIMAGE_BITMAP_STRETCH "FitControl"
  !ifndef MUI_HEADER_TRANSPARENT_TEXT
    !define MUI_HEADER_TRANSPARENT_TEXT
  !endif

  !ifdef MUI_CUSTOMFUNCTION_GUIINIT
    !undef MUI_CUSTOMFUNCTION_GUIINIT
  !endif
  !define MUI_CUSTOMFUNCTION_GUIINIT NovaGuiInit

  !ifdef MUI_CUSTOMFUNCTION_ABORT
    !undef MUI_CUSTOMFUNCTION_ABORT
  !endif
  !define MUI_CUSTOMFUNCTION_ABORT NovaOnUserAbort

  !ifdef MUI_ABORTWARNING
    !undef MUI_ABORTWARNING
  !endif

  ; --- Durum ve arayüz değişkenleri ---
  Var NovaIsTurkish
  Var NovaInstalledVer
  Var NovaInstalledDir
  Var NovaState             ; fresh | upgrade | same | downgrade | partial
  Var NovaRunning           ; "1" ise Nova.exe çalışıyor
  Var NovaForeignDesktop    ; "1" ise masaüstü Nova.lnk başka bir kurulumu gösteriyor
  Var NovaForeignStartMenu  ; "1" ise Başlat menüsü Nova.lnk başka bir kurulumu gösteriyor
  Var NovaUserPassedDir     ; "1" ise /D= verildi
  Var NovaDirLocked         ; "1" ise klasör kurulu Nova'nınki, değiştirilemez
  Var NovaDirExistedBefore  ; "1" ise kurulum öncesi hedef klasör zaten vardı
  Var NovaInstallDone       ; "1" ise kurulum başarıyla bitti
  Var NovaInInstFiles       ; "1" ise dosya kopyalama sayfasındayız

  Var NovaOptDesktop        ; "1" / "0"
  Var NovaOptStartMenu      ; "1" / "0"
  Var NovaOptLaunch         ; "1" / "0"
  Var NovaDowngradeConfirm  ; "1" / "0"

  ; Font tutamaçları
  Var NovaFontHero
  Var NovaFontTitle
  Var NovaFontSection
  Var NovaFontBody
  Var NovaFontSmall

  ; Geçici sayfa / kontrol tutamaçları
  Var NovaDlg
  Var NovaBgCtrl
  Var NovaBgBmp
  Var NovaHeaderBmpHandle
  Var NovaChkDowngrade
  Var NovaLblDowngrade
  Var NovaEditDir
  Var NovaBtnBrowse
  Var NovaChkDesktop
  Var NovaLblDesktop
  Var NovaChkStartMenu
  Var NovaLblStartMenu
  Var NovaChkLaunch
  Var NovaLblLaunch

  ; Alt düğme konumları (Bitti sayfası sağ hizası ve alt sürüm metni hizası)
  Var NovaCancelLeft
  Var NovaCancelTop
  Var NovaBtnW
  Var NovaBtnH
!endif

; Kısa çeviri makrosu (Windows diline göre TR / EN)
!macro _NovaT outVar trText enText
  ${If} $NovaIsTurkish == "1"
    StrCpy ${outVar} "${trText}"
  ${Else}
    StrCpy ${outVar} "${enText}"
  ${EndIf}
!macroend

; Koyu pencere / kontrol teması yardımcısı (Windows 10/11: #133 AllowDarkModeForWindow + DarkMode_Explorer)
!macro _NovaDarkCtrl hwnd
  Push $R8
  StrCpy $R8 ${hwnd}
  System::Call 'uxtheme::#133(p R8, i 1)'
  System::Call 'uxtheme::SetWindowTheme(p R8, w "DarkMode_Explorer", p 0)'
  Pop $R8
!macroend

; Arka plan BMP'si üstünde her zaman görünür kalan saydam etiket (WS_EX_TRANSPARENT)
!macro _NovaLabel x y w h text outHwnd
  nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_LEFT}|${SS_NOPREFIX} ${WS_EX_TRANSPARENT} ${x} ${y} ${w} ${h} "${text}"
  Pop ${outHwnd}
!macroend

; Tam alan arka plan BMP'si (Karşılama ve Bitti sayfaları: WS_CLIPSIBLINGS açık + devre dışı + HWND_BOTTOM)
!macro _NovaAttachBg bmpPath
  ${NSD_CreateBitmap} 0u 0u 100% 100% ""
  Pop $NovaBgCtrl
  EnableWindow $NovaBgCtrl 0
  ${NSD_SetStretchedImage} $NovaBgCtrl "${bmpPath}" $NovaBgBmp
  ; HWND_BOTTOM = 1, SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE = 0x0013
  System::Call 'user32::SetWindowPos(p $NovaBgCtrl, p 1, i 0, i 0, i 0, i 0, i 0x0013)'
!macroend

; Üst başlık şeridi BMP'si (Durum ve Seçenekler sayfaları: 0..35u, gövde kontrolleriyle asla çakışmaz)
!macro _NovaAttachHeaderBg
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE}|${WS_DISABLED}|${SS_BITMAP}|${SS_REALSIZECONTROL} 0 0u 0u 100% 35u ""
  Pop $NovaBgCtrl
  ${NSD_SetStretchedImage} $NovaBgCtrl "$PLUGINSDIR\nova-header.bmp" $NovaBgBmp
  System::Call 'user32::SetWindowPos(p $NovaBgCtrl, p 1, i 0, i 0, i 0, i 0, i 0x0013)'
  ; Alt kenarda ince buz mavisi ayırıcı çizgi (tam pencere tutarlılığı)
  nsDialogs::CreateControl STATIC ${WS_CHILD}|${WS_VISIBLE} 0 0u 192u 100% 1u ""
  Pop $0
  SetCtlColors $0 "" 0x162C52
!macroend

; ============================================================================
; 1. Üst bilgi ve kurulum kipi (yalnız mevcut kullanıcı, yönetici izni istemez)
; ============================================================================
!macro customHeader
  !ifndef BUILD_UNINSTALLER
    BrandingText "Nova ${VERSION}"
  !endif
!macroend

; electron-builder'ın "Tüm kullanıcılar / Yalnız benim için" sayfasını atla; daima mevcut kullanıcı.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; ============================================================================
; 2. Başlatma (preInit, customInit, durum algılama, sessiz sürüm koruması)
; ============================================================================
!macro preInit
  !ifndef BUILD_UNINSTALLER
    ; /D= verilmişse $INSTDIR daha bu aşamada doludur.
    ${If} $INSTDIR != ""
      StrCpy $NovaUserPassedDir "1"
    ${Else}
      StrCpy $NovaUserPassedDir "0"
    ${EndIf}
  !endif
!macroend

!macro customInit
  StrCpy $NovaInstallDone "0"
  StrCpy $NovaDirExistedBefore "1"
  StrCpy $NovaDirLocked "0"
  StrCpy $NovaInInstFiles "0"
  StrCpy $NovaDowngradeConfirm "0"
  StrCpy $NovaOptLaunch "1"
  StrCpy $NovaOptDesktop "1"
  StrCpy $NovaOptStartMenu "1"
  StrCpy $NovaForeignDesktop "0"
  StrCpy $NovaForeignStartMenu "0"
  StrCpy $NovaRunning "0"
  StrCpy $NovaInstalledVer ""
  StrCpy $NovaInstalledDir ""

  ; Dil seçimi: Windows diline göre otomatik (TR veya EN), dil sorma penceresi yok.
  !ifdef TEST_LANG
    StrCpy $LANGUAGE ${TEST_LANG}
  !endif
  IntOp $0 $LANGUAGE & 0x03FF
  ${If} $0 == 31 ; LANG_TURKISH (0x1F)
    StrCpy $NovaIsTurkish "1"
  ${Else}
    StrCpy $NovaIsTurkish "0"
  ${EndIf}

  ; --- Kurulu sürümü ve ortamı oku ---
  !ifdef TEST_PREVIEW_MODE
    !ifdef TEST_INSTALLED_VER
      StrCpy $NovaInstalledVer "${TEST_INSTALLED_VER}"
    !endif
    !ifdef TEST_INSTALLED_DIR
      StrCpy $NovaInstalledDir "${TEST_INSTALLED_DIR}"
      ${If} $NovaInstalledDir != ""
        StrCpy $INSTDIR "$NovaInstalledDir"
      ${EndIf}
    !endif
    !ifdef TEST_RUNNING
      StrCpy $NovaRunning "1"
    !endif
    !ifdef TEST_FOREIGN_LNK
      StrCpy $NovaForeignDesktop "1"
      StrCpy $NovaOptDesktop "0"
    !endif
    !ifdef TEST_PARTIAL
      StrCpy $NovaState "partial"
    !else
      ${If} $NovaInstalledVer == ""
        StrCpy $NovaState "fresh"
      ${Else}
        Push "${VERSION}"
        Push "$NovaInstalledVer"
        Call NovaCompareVersions
        Pop $0
        ${If} $0 == "1"
          StrCpy $NovaState "upgrade"
        ${ElseIf} $0 == "0"
          StrCpy $NovaState "same"
        ${Else}
          StrCpy $NovaState "downgrade"
        ${EndIf}
      ${EndIf}
    !endif
  !else
    ReadRegStr $NovaInstalledVer HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion"
    ReadRegStr $NovaInstalledDir HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation"
    ${If} $NovaInstalledDir == ""
      ReadRegStr $NovaInstalledDir HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
    ${EndIf}

    ; Kurulu klasör varsa ve /D= verilmediyse varsayılan hedef mevcut kurulum klasörü olsun.
    ${If} $NovaInstalledDir != ""
    ${AndIf} $NovaUserPassedDir != "1"
      StrCpy $INSTDIR "$NovaInstalledDir"
    ${EndIf}

    ; Durumu belirle: yarım kurulum, taze kurulum, güncelleme, aynı sürüm, eski sürüm.
    ${If} $NovaInstalledVer == ""
      ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        StrCpy $NovaState "partial"
      ${Else}
        StrCpy $NovaState "fresh"
      ${EndIf}
    ${Else}
      Push "${VERSION}"
      Push "$NovaInstalledVer"
      Call NovaCompareVersions
      Pop $0
      ${If} $0 == "1"
        StrCpy $NovaState "upgrade"
      ${ElseIf} $0 == "0"
        StrCpy $NovaState "same"
      ${Else}
        StrCpy $NovaState "downgrade"
      ${EndIf}
      ; Kaldırıcı eksikse kurulum yarım kalmıştır; daha yeni sürüm uyarısı yine de öncelikli.
      ${If} $NovaState != "downgrade"
      ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${AndIfNot} ${FileExists} "$INSTDIR\Uninstall ${PRODUCT_FILENAME}.exe"
        StrCpy $NovaState "partial"
      ${EndIf}
    ${EndIf}

    ${If} $NovaInstalledDir != ""
    ${AndIf} $INSTDIR == $NovaInstalledDir
    ${AndIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      StrCpy $NovaDirLocked "1"
    ${EndIf}

    ; Nova.lnk başka bir yeri gösteriyor mu? (Kaynaktan çalışan Nova koruması)
    ${If} ${FileExists} "$DESKTOP\Nova.lnk"
      ReadRegStr $0 HKCU "Software\Nova" "Desktop"
      ${If} $0 != "1"
        StrCpy $NovaForeignDesktop "1"
        StrCpy $NovaOptDesktop "0"
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$SMPROGRAMS\Nova.lnk"
      ReadRegStr $0 HKCU "Software\Nova" "StartMenu"
      ${If} $0 != "1"
        StrCpy $NovaForeignStartMenu "1"
        StrCpy $NovaOptStartMenu "0"
      ${EndIf}
    ${EndIf}

    ; Nova şu an çalışıyor mu? (Yalnız denetle, kapatma)
    nsProcess::_FindProcess "${APP_EXECUTABLE_FILENAME}"
    Pop $0
    ${If} $0 == 0
      StrCpy $NovaRunning "1"
    ${EndIf}
    nsProcess::_Unload
  !endif

  ; Sessiz modda daha yeni sürümün üstüne eski sürüm kurulmaz (--allow-downgrade yoksa 0 dışı kodla çık).
  ${If} ${Silent}
    ${If} $NovaState == "downgrade"
      Call NovaHasAllowDowngrade
      Pop $0
      ${If} $0 != "1"
        SetErrorLevel 2
        Quit
      ${EndIf}
    ${EndIf}
    ${If} $NovaDirLocked != "1"
      Push "$INSTDIR"
      Call NovaNormalizeDir
      Pop $0
      Push "$0"
      Call NovaFolderBlocked
      Pop $1
      Push "$0"
      Call NovaFolderIsForeign
      Pop $2
      ${If} $1 == "1"
      ${OrIf} $2 == "1"
        SetErrorLevel 3
        Quit
      ${EndIf}
      StrCpy $INSTDIR "$0"
    ${Else}
      ; Güncellemede kullanıcının sildiği kısayol geri konmaz.
      ${IfNot} ${FileExists} "$DESKTOP\Nova.lnk"
        StrCpy $NovaOptDesktop "0"
      ${EndIf}
      ${IfNot} ${FileExists} "$SMPROGRAMS\Nova.lnk"
        StrCpy $NovaOptStartMenu "0"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; ============================================================================
; 3. SAYFA 1: Karşılama & SAYFA 2: Durum / Sürüm + ortak kurulum işlevleri
;    (assistedInstaller.nsh tarafından yalnız ana kurulumda, eklentilerden sonra açılır)
; ============================================================================
!macro customWelcomePage
  Page custom NovaWelcomeCreate NovaWelcomeLeave
  Page custom NovaStatusCreate NovaStatusLeave

  ; Sayısal sürüm karşılaştırma: 1.10.0 > 1.9.0, 1.2 == 1.2.0, 1.08.0 == 1.8.0
  ; Yığın girişi: Push <A> ; Push <B> ; Call NovaCompareVersions ; Pop <sonuc>
  ; Sonuç: "0" (A == B), "1" (A > B), "2" (A < B)
  Function NovaCompareVersions
    Exch $R1 ; B
    Exch
    Exch $R0 ; A
    Push $R2
    Push $R3
    Push $R4
    Push $R5
    Push $R6
    Push $R7

    ; Baştaki v/V önekini temizle
    StrCpy $R6 $R0 1
    ${If} $R6 == "v"
    ${OrIf} $R6 == "V"
      StrCpy $R0 $R0 "" 1
    ${EndIf}
    StrCpy $R6 $R1 1
    ${If} $R6 == "v"
    ${OrIf} $R6 == "V"
      StrCpy $R1 $R1 "" 1
    ${EndIf}

    ; Sürüm sonrasındaki - veya + eklerini ayıkla
    StrCpy $R6 0
    ${Do}
      StrCpy $R7 $R0 1 $R6
      ${If} $R7 == ""
      ${OrIf} $R7 == "-"
      ${OrIf} $R7 == "+"
        StrCpy $R0 $R0 $R6
        ${ExitDo}
      ${EndIf}
      IntOp $R6 $R6 + 1
    ${Loop}

    StrCpy $R6 0
    ${Do}
      StrCpy $R7 $R1 1 $R6
      ${If} $R7 == ""
      ${OrIf} $R7 == "-"
      ${OrIf} $R7 == "+"
        StrCpy $R1 $R1 $R6
        ${ExitDo}
      ${EndIf}
      IntOp $R6 $R6 + 1
    ${Loop}

    StrCpy $R4 "0" ; varsayılan sonuç: eşit

    ${Do}
      ${If} $R0 == ""
      ${AndIf} $R1 == ""
        StrCpy $R4 "0"
        ${ExitDo}
      ${EndIf}

      ; A'dan sıradaki noktaya kadar bölümü al
      StrCpy $R6 0
      ${Do}
        StrCpy $R7 $R0 1 $R6
        ${If} $R7 == ""
          StrCpy $R2 $R0
          StrCpy $R0 ""
          ${ExitDo}
        ${EndIf}
        ${If} $R7 == "."
          StrCpy $R2 $R0 $R6
          IntOp $R6 $R6 + 1
          StrCpy $R0 $R0 "" $R6
          ${ExitDo}
        ${EndIf}
        IntOp $R6 $R6 + 1
      ${Loop}

      ; B'den sıradaki noktaya kadar bölümü al
      StrCpy $R6 0
      ${Do}
        StrCpy $R7 $R1 1 $R6
        ${If} $R7 == ""
          StrCpy $R3 $R1
          StrCpy $R1 ""
          ${ExitDo}
        ${EndIf}
        ${If} $R7 == "."
          StrCpy $R3 $R1 $R6
          IntOp $R6 $R6 + 1
          StrCpy $R1 $R1 "" $R6
          ${ExitDo}
        ${EndIf}
        IntOp $R6 $R6 + 1
      ${Loop}

      ; Sekizli (octal) hatasını önlemek için baştaki sıfırları temizle (08 -> 8)
      ${Do}
        StrCpy $R7 $R2 1
        ${If} $R7 == "0"
          StrCpy $R2 $R2 "" 1
        ${Else}
          ${ExitDo}
        ${EndIf}
      ${Loop}
      ${If} $R2 == ""
        StrCpy $R2 "0"
      ${EndIf}

      ${Do}
        StrCpy $R7 $R3 1
        ${If} $R7 == "0"
          StrCpy $R3 $R3 "" 1
        ${Else}
          ${ExitDo}
        ${EndIf}
      ${Loop}
      ${If} $R3 == ""
        StrCpy $R3 "0"
      ${EndIf}

      IntOp $R2 $R2 + 0
      IntOp $R3 $R3 + 0

      IntCmp $R2 $R3 _nova_cmp_eq _nova_cmp_lt _nova_cmp_gt
      _nova_cmp_lt:
        StrCpy $R4 "2"
        ${ExitDo}
      _nova_cmp_gt:
        StrCpy $R4 "1"
        ${ExitDo}
      _nova_cmp_eq:
    ${Loop}

    StrCpy $R0 $R4
    Pop $R7
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Exch $R0
  FunctionEnd

  ; Komut satırında --allow-downgrade var mı? ("1" / "0" döndürür)
  Function NovaHasAllowDowngrade
    Push $R0
    Push $R1
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "--allow-downgrade" $R1
    ${IfNot} ${Errors}
      StrCpy $R0 "1"
    ${Else}
      StrCpy $R0 "0"
    ${EndIf}
    Pop $R1
    Exch $R0
  FunctionEnd

  ; --- Koyu dış çerçeve, yazı tipleri ve başlık görseli (GUI Init) ---
  Function NovaGuiInit
    InitPluginsDir
    File "/oname=$PLUGINSDIR\nova-welcome.bmp" "${NOVA_KURULUM_DIR}\welcome.bmp"
    File "/oname=$PLUGINSDIR\nova-header.bmp"  "${NOVA_KURULUM_DIR}\header.bmp"

    ; Segoe UI yazı tipleri (DPI farkında ölçeklenir)
    CreateFont $NovaFontHero    "Segoe UI" 18 600
    CreateFont $NovaFontTitle   "Segoe UI" 11 600
    CreateFont $NovaFontSection "Segoe UI" 10 600
    CreateFont $NovaFontBody    "Segoe UI" 9  400
    CreateFont $NovaFontSmall   "Segoe UI" 8  400

    ; Windows 10/11 koyu uygulama kipi ve koyu başlık çubuğu
    System::Call 'uxtheme::#135(i 2)'
    System::Call 'uxtheme::#133(p $HWNDPARENT, i 1)'
    System::Call 'uxtheme::#136()'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, *i 1, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 19, *i 1, i 4)'

    ; Dış pencere zeminini koyu lacivert yap (gri boşluk kalmasın)
    SetCtlColors $HWNDPARENT 0xEEF6FF 0x040C1D

    ; Klasik gri ayırıcı çizgileri gizle (1035 alt, 1036 üst başlık, 1045 tam pencere)
    ShowWindow $mui.Line.Standard ${SW_HIDE}
    ShowWindow $mui.Line.FullWindow ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 1036
    ShowWindow $0 ${SW_HIDE}

    ; Alt düğme konumlarını kaydet
    System::Call '*(i 0, i 0, i 0, i 0) p .r1'
    System::Call 'user32::GetWindowRect(p $mui.Button.Cancel, p r1)'
    System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r1, i 2)'
    System::Call '*$1(i .r2, i .r3, i .r4, i .r5)'
    StrCpy $NovaCancelLeft $2
    StrCpy $NovaCancelTop  $3
    IntOp $NovaBtnW $4 - $2
    IntOp $NovaBtnH $5 - $3
    System::Free $1

    ; Alt marka yazısını alt düğmelerin dikey ortasına hizala
    ShowWindow $mui.Branding.Background ${SW_HIDE}
    SendMessage $mui.Branding.Text ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $mui.Branding.Text 0x6A86AD 0x040C1D
    IntOp $4 $NovaCancelTop + 4
    System::Call 'user32::MoveWindow(p $mui.Branding.Text, i 14, i $4, i 150, i 18, i 1)'

    ; Alt düğmeler (Geri / İleri / Vazgeç)
    !insertmacro _NovaDarkCtrl $mui.Button.Back
    !insertmacro _NovaDarkCtrl $mui.Button.Next
    !insertmacro _NovaDarkCtrl $mui.Button.Cancel
    SendMessage $mui.Button.Back   ${WM_SETFONT} $NovaFontBody 0
    SendMessage $mui.Button.Next   ${WM_SETFONT} $NovaFontBody 0
    SendMessage $mui.Button.Cancel ${WM_SETFONT} $NovaFontBody 0

    ; Üst başlık metinleri (İlerleme sayfasında header.bmp üstünde görünür; WS_EX_TRANSPARENT)
    SendMessage $mui.Header.Text    ${WM_SETFONT} $NovaFontTitle 0
    SendMessage $mui.Header.SubText ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $mui.Header.Text    0xEEF6FF transparent
    SetCtlColors $mui.Header.SubText 0x9FD4FF transparent
    SetCtlColors $mui.Header.Background "" 0x040C1D

    System::Call 'user32::GetWindowLong(p $mui.Header.Text, i -20) i .r0'
    IntOp $0 $0 | 0x00000020
    System::Call 'user32::SetWindowLong(p $mui.Header.Text, i -20, i r0)'
    System::Call 'user32::GetWindowLong(p $mui.Header.SubText, i -20) i .r0'
    IntOp $0 $0 | 0x00000020
    System::Call 'user32::SetWindowLong(p $mui.Header.SubText, i -20, i r0)'

    ; Üst başlık görselini (1046) tüm başlık alanına (1034) tam sığdır ve metinlerin arkasına koy
    System::Call '*(i 0, i 0, i 0, i 0) p .r1'
    System::Call 'user32::GetClientRect(p $mui.Header.Background, p r1)'
    System::Call '*$1(i, i, i .r2, i .r3)'
    System::Free $1
    ${If} $2 > 0
    ${AndIf} $3 > 0
      System::Call 'user32::MoveWindow(p $mui.Header.Image, i 0, i 0, i r2, i r3, i 1)'
      ${NSD_SetStretchedImage} $mui.Header.Image "$PLUGINSDIR\nova-header.bmp" $NovaHeaderBmpHandle
      System::Call 'user32::SetWindowPos(p $mui.Header.Image, p 1, i 0, i 0, i 0, i 0, i 0x0013)'
    ${EndIf}
    ; Başlık metinlerini header.bmp sol boşluğuna hizala (sağdaki küreyle çakışmasın)
    System::Call 'user32::MoveWindow(p $mui.Header.Text, i 24, i 10, i 390, i 22, i 1)'
    System::Call 'user32::MoveWindow(p $mui.Header.SubText, i 24, i 32, i 390, i 18, i 1)'
    ShowWindow $mui.Header.Background ${SW_HIDE}

    !insertmacro _NovaT $0 "Vazgeç" "Cancel"
    SendMessage $mui.Button.Cancel ${WM_SETTEXT} 0 "STR:$0"
    !insertmacro _NovaT $0 "Geri" "Back"
    SendMessage $mui.Button.Back ${WM_SETTEXT} 0 "STR:$0"
  FunctionEnd

  Function NovaEnterFullWindow
    LockWindow on
    ShowWindow $mui.Header.Background ${SW_HIDE}
    ShowWindow $mui.Header.Text       ${SW_HIDE}
    ShowWindow $mui.Header.SubText    ${SW_HIDE}
    ShowWindow $mui.Header.Image      ${SW_HIDE}
    ShowWindow $mui.Line.Standard     ${SW_HIDE}
    ShowWindow $mui.Line.FullWindow   ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 1036
    ShowWindow $0                     ${SW_HIDE}
    ShowWindow $mui.Branding.Background ${SW_HIDE}
    ShowWindow $mui.Branding.Text     ${SW_NORMAL}
    LockWindow off
  FunctionEnd

  Function NovaLeaveFullWindow
    LockWindow on
    ShowWindow $mui.Header.Background ${SW_HIDE}
    ShowWindow $mui.Header.Image      ${SW_NORMAL}
    System::Call 'user32::SetWindowPos(p $mui.Header.Image, p 1, i 0, i 0, i 0, i 0, i 0x0013)'
    ShowWindow $mui.Header.Text       ${SW_NORMAL}
    ShowWindow $mui.Header.SubText    ${SW_NORMAL}
    System::Call 'user32::SetWindowPos(p $mui.Header.Text, p 0, i 0, i 0, i 0, i 0, i 0x0013)'
    System::Call 'user32::SetWindowPos(p $mui.Header.SubText, p 0, i 0, i 0, i 0, i 0, i 0x0013)'
    ShowWindow $mui.Line.Standard     ${SW_HIDE}
    ShowWindow $mui.Line.FullWindow   ${SW_HIDE}
    GetDlgItem $0 $HWNDPARENT 1036
    ShowWindow $0                     ${SW_HIDE}
    ShowWindow $mui.Branding.Background ${SW_HIDE}
    ShowWindow $mui.Branding.Text     ${SW_NORMAL}
    LockWindow off
    System::Call 'user32::InvalidateRect(p $mui.Header.Text, p 0, i 1)'
    System::Call 'user32::InvalidateRect(p $mui.Header.SubText, p 0, i 1)'
  FunctionEnd

  ; --- SAYFA 1: Karşılama ---
  Function NovaWelcomeCreate
    Call NovaEnterFullWindow

    !insertmacro _NovaT $0 "İleri" "Next"
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$0"
    EnableWindow $mui.Button.Next 1
    ShowWindow $mui.Button.Back ${SW_HIDE}
    EnableWindow $mui.Button.Back 0
    ShowWindow $mui.Button.Cancel ${SW_NORMAL}
    EnableWindow $mui.Button.Cancel 1

    nsDialogs::Create 1044
    Pop $NovaDlg
    ${If} $NovaDlg == error
      Abort
    ${EndIf}
    SetCtlColors $NovaDlg 0xEEF6FF 0x040C1D

    !insertmacro _NovaLabel 142u 24u 174u 11u "NOVA  ${VERSION}" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x9FD4FF transparent

    !insertmacro _NovaT $1 "Nova Kurulum" "Nova Setup"
    !insertmacro _NovaLabel 142u 38u 174u 24u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontHero 0
    SetCtlColors $0 0xEEF6FF transparent

    !insertmacro _NovaT $1 \
      "Sesle çalışan yerel yapay zekâ asistanın. Birkaç kısa adımda bilgisayarına kurulacak." \
      "Your local, voice-driven AI assistant. Setup takes just a few short steps."
    !insertmacro _NovaLabel 142u 68u 174u 34u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontBody 0
    SetCtlColors $0 0xC6DAF5 transparent

    !insertmacro _NovaT $1 \
      "• Yalnız kendi hesabına kurulur, yönetici izni istemez.$\r$\n• Ayarların ve verilerin ayrı profil klasöründe korunur." \
      "• Installs for your user account only — no admin rights needed.$\r$\n• Your settings and data stay safe in your profile folder."
    !insertmacro _NovaLabel 142u 112u 174u 44u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x8FA8CC transparent

    !insertmacro _NovaT $1 \
      "Devam etmek için İleri'ye bas." \
      "Click Next to check your current setup."
    !insertmacro _NovaLabel 142u 162u 174u 14u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0xFFD9A0 transparent

    !insertmacro _NovaAttachBg "$PLUGINSDIR\nova-welcome.bmp"

    SendMessage $HWNDPARENT ${DM_SETDEFID} 1 0
    ${NSD_SetFocus} $mui.Button.Next

    nsDialogs::Show
    ${NSD_FreeImage} $NovaBgBmp
  FunctionEnd

  Function NovaWelcomeLeave
  FunctionEnd

  ; --- SAYFA 2: Durum / Sürüm ---
  Function NovaStatusCreate
    Call NovaEnterFullWindow

    ShowWindow $mui.Button.Back ${SW_NORMAL}
    EnableWindow $mui.Button.Back 1
    ShowWindow $mui.Button.Cancel ${SW_NORMAL}
    EnableWindow $mui.Button.Cancel 1

    !insertmacro _NovaT $0 "Geri" "Back"
    SendMessage $mui.Button.Back ${WM_SETTEXT} 0 "STR:$0"
    !insertmacro _NovaT $0 "İleri" "Next"
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$0"

    nsDialogs::Create 1044
    Pop $NovaDlg
    ${If} $NovaDlg == error
      Abort
    ${EndIf}
    SetCtlColors $NovaDlg 0xEEF6FF 0x040C1D

    ; Üst başlık şeridi (0..35u)
    !insertmacro _NovaT $1 "Kurulum Durumu" "Installation Status"
    !insertmacro _NovaLabel 16u 6u 266u 13u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontTitle 0
    SetCtlColors $0 0xEEF6FF transparent

    !insertmacro _NovaT $1 \
      "Bilgisayarındaki mevcut Nova durumu denetlendi" \
      "Checked existing Nova installation on this PC"
    !insertmacro _NovaLabel 16u 20u 266u 11u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x9FD4FF transparent

    ; Duruma özel başlık ve açıklama
    ${If} $NovaState == "fresh"
      !insertmacro _NovaT $1 "Nova ${VERSION} kurulacak" "Nova ${VERSION} will be installed"
      !insertmacro _NovaT $2 \
        "Bu bilgisayarda kurulu bir Nova bulunamadı. Kurulum tamamlanınca Nova ${VERSION} kullanıma hazır olacak." \
        "No existing Nova installation was found. Once complete, Nova ${VERSION} will be ready to use."
      StrCpy $3 "0x9FD4FF"
    ${ElseIf} $NovaState == "upgrade"
      !insertmacro _NovaT $1 \
        "Nova $NovaInstalledVer kurulu — ${VERSION} sürümüne güncellenecek" \
        "Nova $NovaInstalledVer is installed — updating to ${VERSION}"
      !insertmacro _NovaT $2 \
        "Nova $NovaInstalledVer kurulu. ${VERSION} sürümüne güncellenecek; ayarların ve verilerin kalır." \
        "Nova $NovaInstalledVer is installed. It will be updated to ${VERSION}; your settings and data will stay intact."
      StrCpy $3 "0x9FD4FF"
    ${ElseIf} $NovaState == "same"
      !insertmacro _NovaT $1 \
        "Bu sürüm zaten kurulu (${VERSION})" \
        "This version is already installed (${VERSION})"
      !insertmacro _NovaT $2 \
        "Nova ${VERSION} bu bilgisayarda zaten kurulu. Devam edersen uygulama dosyaları onarılır; ayarların ve verilerin kalır." \
        "Nova ${VERSION} is already installed. Continuing will repair program files while keeping your settings and data."
      StrCpy $3 "0x9FD4FF"
    ${ElseIf} $NovaState == "partial"
      !insertmacro _NovaT $1 \
        "Önceki kurulum yarım kalmış, onarılacak" \
        "Previous installation is incomplete and will be repaired"
      !insertmacro _NovaT $2 \
        "Hedef klasörde Nova.exe bulundu ancak kaldırıcı veya kurulum kaydı eksik. Dosyalar onarılacak; kullanıcı verilerin korunur." \
        "Nova.exe exists in the target folder, but the uninstaller or registry record is missing. Program files will be repaired; user data is preserved."
      StrCpy $3 "0xFFD9A0"
    ${Else}
      !insertmacro _NovaT $1 \
        "Bilgisayarında daha yeni bir Nova var ($NovaInstalledVer)" \
        "A newer Nova is already installed ($NovaInstalledVer)"
      !insertmacro _NovaT $2 \
        "Bilgisayarında daha yeni bir Nova var ($NovaInstalledVer). Bu dosya eski (${VERSION}). Gerekmedikçe Vazgeç'e bas." \
        "Your PC already has a newer Nova ($NovaInstalledVer). This installer is older (${VERSION}). Click Cancel unless you really need to roll back."
      StrCpy $3 "0xFFB470"
    ${EndIf}

    !insertmacro _NovaLabel 16u 46u 299u 15u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSection 0
    ${If} $3 == "0xFFB470"
      SetCtlColors $0 0xFFB470 0x040C1D
    ${ElseIf} $3 == "0xFFD9A0"
      SetCtlColors $0 0xFFD9A0 0x040C1D
    ${Else}
      SetCtlColors $0 0x9FD4FF 0x040C1D
    ${EndIf}

    !insertmacro _NovaLabel 16u 63u 299u 30u "$2" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontBody 0
    SetCtlColors $0 0xEEF6FF 0x040C1D

    StrCpy $R9 98

    ; Daha yeni sürüm kuruluysa: ayrı onay kutusu işaretlenmeden İleri kapalı!
    ${If} $NovaState == "downgrade"
      ${NSD_CreateCheckbox} 16u 96u 12u 12u ""
      Pop $NovaChkDowngrade
      !insertmacro _NovaDarkCtrl $NovaChkDowngrade
      SetCtlColors $NovaChkDowngrade "" 0x040C1D
      ${NSD_OnClick} $NovaChkDowngrade NovaOnDowngradeToggle

      !insertmacro _NovaT $1 \
        "Yine de eski sürüme (${VERSION}) dönmek istiyorum" \
        "I still want to downgrade to the older version (${VERSION})"
      nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_LEFT}|${SS_NOPREFIX}|${SS_NOTIFY} 0 31u 97u 284u 14u "$1"
      Pop $NovaLblDowngrade
      SendMessage $NovaLblDowngrade ${WM_SETFONT} $NovaFontBody 0
      SetCtlColors $NovaLblDowngrade 0xFFD9A0 0x040C1D
      ${NSD_OnClick} $NovaLblDowngrade NovaOnDowngradeLabelClick

      ${If} $NovaDowngradeConfirm == "1"
        ${NSD_Check} $NovaChkDowngrade
        EnableWindow $mui.Button.Next 1
      ${Else}
        ${NSD_Uncheck} $NovaChkDowngrade
        EnableWindow $mui.Button.Next 0
      ${EndIf}
      StrCpy $R9 116
    ${Else}
      EnableWindow $mui.Button.Next 1
    ${EndIf}

    ; Nova çalışıyorsa uyar
    ${If} $NovaRunning == "1"
      !insertmacro _NovaT $1 \
        "! Nova şu an açık. Kurulum başlarken kapatılacak; çalışan iş yarım kalabilir." \
        "! Nova is running and will close when setup starts; active jobs may stop."
      !insertmacro _NovaLabel 16u $R9u 299u 24u "$1" $0
      SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
      SetCtlColors $0 0xFFB470 0x040C1D
      IntOp $R9 $R9 + 25
    ${EndIf}

    ; Kaynaktan çalışan Nova kısayolu varsa uyar
    ${If} $NovaForeignDesktop == "1"
    ${OrIf} $NovaForeignStartMenu == "1"
      !insertmacro _NovaT $1 \
        "• Mevcut Nova kısayolu başka bir konumu gösteriyor (kaynaktan çalışan Nova). Bu kısayola dokunulmayacak." \
        "• An existing Nova shortcut points elsewhere (source-run Nova). It will not be touched."
      !insertmacro _NovaLabel 16u $R9u 299u 24u "$1" $0
      SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
      SetCtlColors $0 0xFFD9A0 0x040C1D
    ${EndIf}

    ; Hedef klasör özeti
    !insertmacro _NovaT $1 "Hedef klasör: $INSTDIR" "Target folder: $INSTDIR"
    !insertmacro _NovaLabel 16u 168u 299u 14u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x8FA8CC 0x040C1D

    !insertmacro _NovaAttachHeaderBg

    ; Eski sürüm uyarısında varsayılan odak Vazgeç'te olsun!
    ${If} $NovaState == "downgrade"
    ${AndIf} $NovaDowngradeConfirm != "1"
      SendMessage $HWNDPARENT ${DM_SETDEFID} 2 0
      ${NSD_SetFocus} $mui.Button.Cancel
    ${Else}
      SendMessage $HWNDPARENT ${DM_SETDEFID} 1 0
      ${NSD_SetFocus} $mui.Button.Next
    ${EndIf}

    nsDialogs::Show
    ${NSD_FreeImage} $NovaBgBmp
  FunctionEnd

  Function NovaOnDowngradeToggle
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkDowngrade $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $NovaDowngradeConfirm "1"
      EnableWindow $mui.Button.Next 1
      SendMessage $HWNDPARENT ${DM_SETDEFID} 1 0
    ${Else}
      StrCpy $NovaDowngradeConfirm "0"
      EnableWindow $mui.Button.Next 0
      SendMessage $HWNDPARENT ${DM_SETDEFID} 2 0
    ${EndIf}
  FunctionEnd

  Function NovaOnDowngradeLabelClick
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkDowngrade $0
    ${If} $0 == ${BST_CHECKED}
      ${NSD_Uncheck} $NovaChkDowngrade
    ${Else}
      ${NSD_Check} $NovaChkDowngrade
    ${EndIf}
    Push $0
    Call NovaOnDowngradeToggle
  FunctionEnd

  Function NovaStatusLeave
    ${If} $NovaState == "downgrade"
    ${AndIf} $NovaDowngradeConfirm != "1"
      Abort
    ${EndIf}
  FunctionEnd

  ; --- Vazgeçme ve hata kurtarma (yarım klasör bırakmaz, eski kurulumu bozmaz) ---
  Function NovaCleanupHalfInstall
    ${If} $NovaDirExistedBefore != "1"
    ${AndIf} $NovaInstallDone != "1"
    ${AndIf} $INSTDIR != ""
    ${AndIf} $INSTDIR != "$APPDATA\Nova"
      StrLen $0 $INSTDIR
      ${If} $0 > 4
        RMDir /r "$INSTDIR"
      ${EndIf}
    ${EndIf}
  FunctionEnd

  Function NovaOnUserAbort
    ${If} $NovaInInstFiles == "1"
      Call NovaCleanupHalfInstall
    ${EndIf}
  FunctionEnd

  Function .onInstFailed
    Call NovaCleanupHalfInstall
  FunctionEnd
!macroend

; ============================================================================
; 4. SAYFA 3: Seçenekler & SAYFA 4: İlerleme kancaları (customPageAfterChangeDir)
; ============================================================================
!macro customPageAfterChangeDir
  Page custom NovaOptionsCreate NovaOptionsLeave

  Function NovaOptionsCreate
    Call NovaEnterFullWindow

    ShowWindow $mui.Button.Back ${SW_NORMAL}
    EnableWindow $mui.Button.Back 1
    ShowWindow $mui.Button.Cancel ${SW_NORMAL}
    EnableWindow $mui.Button.Cancel 1
    EnableWindow $mui.Button.Next 1

    !insertmacro _NovaT $0 "Geri" "Back"
    SendMessage $mui.Button.Back ${WM_SETTEXT} 0 "STR:$0"

    ; Ana eylem düğmesi duruma göre adlandırılır
    ${If} $NovaState == "upgrade"
      !insertmacro _NovaT $0 "Güncelle" "Update"
    ${ElseIf} $NovaState == "same"
    ${OrIf} $NovaState == "partial"
      !insertmacro _NovaT $0 "Onar" "Repair"
    ${ElseIf} $NovaState == "downgrade"
      !insertmacro _NovaT $0 "Eski Sürümü Kur" "Install Older"
    ${Else}
      !insertmacro _NovaT $0 "Kur" "Install"
    ${EndIf}
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$0"

    nsDialogs::Create 1044
    Pop $NovaDlg
    ${If} $NovaDlg == error
      Abort
    ${EndIf}
    SetCtlColors $NovaDlg 0xEEF6FF 0x040C1D

    ; Üst başlık şeridi
    !insertmacro _NovaT $1 "Kurulum Seçenekleri" "Installation Options"
    !insertmacro _NovaLabel 16u 6u 266u 13u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontTitle 0
    SetCtlColors $0 0xEEF6FF transparent

    !insertmacro _NovaT $1 \
      "Kurulum klasörünü ve kısayolları seç" \
      "Choose the installation folder and shortcuts"
    !insertmacro _NovaLabel 16u 20u 266u 11u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x9FD4FF transparent

    ; Klasör bölümü
    !insertmacro _NovaT $1 "Kurulum klasörü" "Installation folder"
    !insertmacro _NovaLabel 16u 46u 299u 12u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSection 0
    SetCtlColors $0 0xEEF6FF 0x040C1D

    ${NSD_CreateDirRequest} 16u 61u 232u 15u "$INSTDIR"
    Pop $NovaEditDir
    SendMessage $NovaEditDir ${WM_SETFONT} $NovaFontBody 0
    !insertmacro _NovaDarkCtrl $NovaEditDir
    SetCtlColors $NovaEditDir 0xEEF6FF 0x0A1836

    !insertmacro _NovaT $1 "Gözat…" "Browse…"
    ${NSD_CreateBrowseButton} 254u 60u 61u 17u "$1"
    Pop $NovaBtnBrowse
    SendMessage $NovaBtnBrowse ${WM_SETFONT} $NovaFontBody 0
    !insertmacro _NovaDarkCtrl $NovaBtnBrowse
    ${NSD_OnClick} $NovaBtnBrowse NovaOnBrowseClick
    ${If} $NovaDirLocked == "1"
      SendMessage $NovaEditDir ${EM_SETREADONLY} 1 0
      EnableWindow $NovaBtnBrowse 0
    ${EndIf}

    !insertmacro _NovaT $1 \
      "Ayarların ve verilerin ayrı olarak %APPDATA%\Nova klasöründe saklanır." \
      "Your settings and data are stored separately in %APPDATA%\Nova."
    !insertmacro _NovaLabel 16u 80u 299u 12u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x8FA8CC 0x040C1D

    ; Kısayollar bölümü
    !insertmacro _NovaT $1 "Kısayollar" "Shortcuts"
    !insertmacro _NovaLabel 16u 100u 299u 12u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSection 0
    SetCtlColors $0 0xEEF6FF 0x040C1D

    ; Masaüstü kısayolu
    ${NSD_CreateCheckbox} 16u 116u 12u 12u ""
    Pop $NovaChkDesktop
    !insertmacro _NovaDarkCtrl $NovaChkDesktop
    SetCtlColors $NovaChkDesktop "" 0x040C1D

    ${If} $NovaForeignDesktop == "1"
      ${NSD_Uncheck} $NovaChkDesktop
      EnableWindow $NovaChkDesktop 0
      !insertmacro _NovaT $1 \
        "Masaüstü kısayolu başka bir Nova'yı açıyor, değişmeyecek" \
        "The desktop shortcut opens another Nova and will not change"
      !insertmacro _NovaLabel 31u 117u 284u 14u "$1" $NovaLblDesktop
      SendMessage $NovaLblDesktop ${WM_SETFONT} $NovaFontSmall 0
      SetCtlColors $NovaLblDesktop 0xFFD9A0 0x040C1D
    ${Else}
      ${If} $NovaOptDesktop == "1"
        ${NSD_Check} $NovaChkDesktop
      ${EndIf}
      ${NSD_OnClick} $NovaChkDesktop NovaOnDesktopToggle
      !insertmacro _NovaT $1 "Masaüstüne Nova kısayolu ekle" "Create Desktop shortcut"
      nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_LEFT}|${SS_NOPREFIX}|${SS_NOTIFY} 0 31u 117u 284u 14u "$1"
      Pop $NovaLblDesktop
      SendMessage $NovaLblDesktop ${WM_SETFONT} $NovaFontBody 0
      SetCtlColors $NovaLblDesktop 0xEEF6FF 0x040C1D
      ${NSD_OnClick} $NovaLblDesktop NovaOnDesktopLabelClick
    ${EndIf}

    ; Başlat menüsü kısayolu
    ${NSD_CreateCheckbox} 16u 135u 12u 12u ""
    Pop $NovaChkStartMenu
    !insertmacro _NovaDarkCtrl $NovaChkStartMenu
    SetCtlColors $NovaChkStartMenu "" 0x040C1D

    ${If} $NovaForeignStartMenu == "1"
      ${NSD_Uncheck} $NovaChkStartMenu
      EnableWindow $NovaChkStartMenu 0
      !insertmacro _NovaT $1 \
        "Başlat menüsü kısayolu başka bir Nova'yı açıyor, değişmeyecek" \
        "The Start menu shortcut opens another Nova and will not change"
      !insertmacro _NovaLabel 31u 136u 284u 14u "$1" $NovaLblStartMenu
      SendMessage $NovaLblStartMenu ${WM_SETFONT} $NovaFontSmall 0
      SetCtlColors $NovaLblStartMenu 0xFFD9A0 0x040C1D
    ${Else}
      ${If} $NovaOptStartMenu == "1"
        ${NSD_Check} $NovaChkStartMenu
      ${EndIf}
      ${NSD_OnClick} $NovaChkStartMenu NovaOnStartMenuToggle
      !insertmacro _NovaT $1 "Başlat menüsüne Nova kısayolu ekle" "Create Start Menu shortcut"
      nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_LEFT}|${SS_NOPREFIX}|${SS_NOTIFY} 0 31u 136u 284u 14u "$1"
      Pop $NovaLblStartMenu
      SendMessage $NovaLblStartMenu ${WM_SETFONT} $NovaFontBody 0
      SetCtlColors $NovaLblStartMenu 0xEEF6FF 0x040C1D
      ${NSD_OnClick} $NovaLblStartMenu NovaOnStartMenuLabelClick
    ${EndIf}

    ; Alt bilgi: işlem özeti
    ${If} $NovaRunning == "1"
      !insertmacro _NovaT $1 \
        "Kurulum başlayınca açık olan Nova kapatılacak." \
        "Running Nova will be closed when installation starts."
      StrCpy $2 "0xFFB470"
    ${Else}
      !insertmacro _NovaT $1 \
        "Kurulum tamamlanmadan vazgeçersen bilgisayarına hiçbir şey yazılmaz." \
        "If you cancel before installing, nothing is written to your computer."
      StrCpy $2 "0x8FA8CC"
    ${EndIf}
    !insertmacro _NovaLabel 16u 162u 299u 16u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    ${If} $2 == "0xFFB470"
      SetCtlColors $0 0xFFB470 0x040C1D
    ${Else}
      SetCtlColors $0 0x8FA8CC 0x040C1D
    ${EndIf}

    !insertmacro _NovaAttachHeaderBg

    SendMessage $HWNDPARENT ${DM_SETDEFID} 1 0
    ${NSD_SetFocus} $mui.Button.Next

    nsDialogs::Show
    ${NSD_FreeImage} $NovaBgBmp
  FunctionEnd

  Function NovaOnBrowseClick
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetText} $NovaEditDir $0
    !insertmacro _NovaT $1 "Nova kurulum klasörünü seç" "Select Nova installation folder"
    nsDialogs::SelectFolderDialog "$1" "$0"
    Pop $0
    ${If} $0 != error
    ${AndIf} $0 != ""
      ${NSD_SetText} $NovaEditDir "$0"
    ${EndIf}
  FunctionEnd

  Function NovaOnDesktopToggle
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkDesktop $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $NovaOptDesktop "1"
    ${Else}
      StrCpy $NovaOptDesktop "0"
    ${EndIf}
  FunctionEnd

  Function NovaOnDesktopLabelClick
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkDesktop $0
    ${If} $0 == ${BST_CHECKED}
      ${NSD_Uncheck} $NovaChkDesktop
    ${Else}
      ${NSD_Check} $NovaChkDesktop
    ${EndIf}
    Push $0
    Call NovaOnDesktopToggle
  FunctionEnd

  Function NovaOnStartMenuToggle
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkStartMenu $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $NovaOptStartMenu "1"
    ${Else}
      StrCpy $NovaOptStartMenu "0"
    ${EndIf}
  FunctionEnd

  Function NovaOnStartMenuLabelClick
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkStartMenu $0
    ${If} $0 == ${BST_CHECKED}
      ${NSD_Uncheck} $NovaChkStartMenu
    ${Else}
      ${NSD_Check} $NovaChkStartMenu
    ${EndIf}
    Push $0
    Call NovaOnStartMenuToggle
  FunctionEnd

  ; Yolu tam yola çevirir (.. ve / çözülür, sondaki \ atılır). Sürücü harfiyle başlamıyorsa "" döndürür.
  Function NovaNormalizeDir
    Exch $R0
    Push $R1
    StrCpy $R1 $R0 1 1
    ${If} $R1 != ":"
      StrCpy $R0 ""
    ${Else}
      System::Call 'kernel32::GetFullPathName(t R0, i ${NSIS_MAX_STRLEN}, t .R0, p 0) i .R1'
      ${Do}
        StrCpy $R1 $R0 1 -1
        ${If} $R1 == "\"
          StrCpy $R0 $R0 -1
        ${Else}
          ${ExitDo}
        ${EndIf}
      ${Loop}
    ${EndIf}
    Pop $R1
    Exch $R0
  FunctionEnd

  ; Sürücü kökü ya da kullanıcı verisiyle ($APPDATA\Nova) iki yönde çakışan klasör için "1".
  Function NovaFolderBlocked
    Exch $R0
    Push $R1
    Push $R2
    Push $R3
    Push $R4
    StrCpy $R4 "0"
    StrLen $R2 $R0
    ${If} $R2 <= 3
      StrCpy $R4 "1"
    ${EndIf}
    StrCpy $R1 "$APPDATA\Nova\"
    StrLen $R2 $R1
    StrCpy $R3 "$R0\" $R2
    ${If} $R3 == $R1
      StrCpy $R4 "1"
    ${EndIf}
    StrLen $R2 "$R0\"
    StrCpy $R3 $R1 $R2
    ${If} $R3 == "$R0\"
      StrCpy $R4 "1"
    ${EndIf}
    StrCpy $R0 $R4
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Exch $R0
  FunctionEnd
  ; Klasör dolu ve içinde Nova yoksa "1", yoksa / boşsa / Nova kuruluysa "0" döndürür.
  Function NovaFolderIsForeign
    Exch $R0
    Push $R1
    Push $R2
    Push $R3
    StrCpy $R3 "0"
    ${If} ${FileExists} "$R0\${APP_EXECUTABLE_FILENAME}"
    ${AndIf} ${FileExists} "$R0\resources\*.*"
      Goto bitti
    ${EndIf}
    FindFirst $R1 $R2 "$R0\*.*"
    dongu:
      StrCmp $R2 "" kapat
      StrCmp $R2 "." sonraki
      StrCmp $R2 ".." sonraki
      StrCpy $R3 "1"
      Goto kapat
    sonraki:
      FindNext $R1 $R2
      Goto dongu
    kapat:
      FindClose $R1
    bitti:
    StrCpy $R0 $R3
    Pop $R3
    Pop $R2
    Pop $R1
    Exch $R0
  FunctionEnd

  Function NovaOptionsLeave
    ; Kurulu Nova kendi klasöründe güncellenir ya da onarılır.
    ${If} $NovaDirLocked == "1"
      StrCpy $NovaDirExistedBefore "1"
      Return
    ${EndIf}

    ${NSD_GetText} $NovaEditDir $0
    Push "$0"
    Call NovaNormalizeDir
    Pop $0
    Push "$0"
    Call NovaFolderBlocked
    Pop $1
    ${If} $1 == "1"
      !insertmacro _NovaT $2 \
        "Buraya kurulamaz. Lütfen başka bir klasör seç (örneğin: $LOCALAPPDATA\Programs\Nova)." \
        "Nova cannot be installed here. Please choose another folder (for example: $LOCALAPPDATA\Programs\Nova)."
      MessageBox MB_OK|MB_ICONEXCLAMATION "$2"
      Abort
    ${EndIf}

    ; Kaldırıcı ve güncelleme $INSTDIR'i tümüyle siler: başka dosyaların durduğu klasöre doğrudan kurulmaz.
    Push "$0"
    Call NovaFolderIsForeign
    Pop $1
    ${If} $1 == "1"
      StrCpy $0 "$0\Nova"
      Push "$0"
      Call NovaFolderIsForeign
      Pop $1
      ${If} $1 == "1"
        !insertmacro _NovaT $2 \
          "Bu klasörde başka dosyalar var. Lütfen boş ya da yeni bir klasör seç." \
          "This folder contains other files. Please choose an empty or new folder."
        MessageBox MB_OK|MB_ICONEXCLAMATION "$2"
        Abort
      ${EndIf}
      !insertmacro _NovaT $2 \
        "Seçtiğin klasörde başka dosyalar var. Nova kendi klasörüne kurulacak:$\r$\n$0" \
        "The folder you chose contains other files. Nova will be installed in its own folder:$\r$\n$0"
      MessageBox MB_OKCANCEL|MB_ICONINFORMATION "$2" IDOK +2
      Abort
      ${NSD_SetText} $NovaEditDir "$0"
    ${EndIf}

    StrCpy $INSTDIR "$0"
    ${If} ${FileExists} "$INSTDIR\*.*"
      StrCpy $NovaDirExistedBefore "1"
    ${Else}
      StrCpy $NovaDirExistedBefore "0"
    ${EndIf}
  FunctionEnd

  ; --- SAYFA 4: İlerleme (MUI_PAGE_INSTFILES koyu tema kancaları) ---
  Function NovaInstFilesPre
    StrCpy $NovaInInstFiles "1"
    Call NovaLeaveFullWindow
  FunctionEnd

  Function NovaInstFilesShow
    ${If} $NovaState == "upgrade"
      !insertmacro _NovaT $4 "Nova ${VERSION} Güncelleniyor" "Updating to Nova ${VERSION}"
      !insertmacro _NovaT $5 "Uygulama dosyaları yenileniyor; ayarların korunuyor…" "Updating program files; your settings stay safe…"
    ${ElseIf} $NovaState == "same"
    ${OrIf} $NovaState == "partial"
      !insertmacro _NovaT $4 "Nova ${VERSION} Onarılıyor" "Repairing Nova ${VERSION}"
      !insertmacro _NovaT $5 "Eksik veya bozuk uygulama dosyaları yenileniyor…" "Restoring application files…"
    ${Else}
      !insertmacro _NovaT $4 "Nova ${VERSION} Kuruluyor" "Installing Nova ${VERSION}"
      !insertmacro _NovaT $5 "Lütfen kurulum tamamlanırken bekle…" "Please wait while Nova is being installed…"
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$4" "$5"

    !insertmacro _NovaT $4 "Geri" "Back"
    SendMessage $mui.Button.Back ${WM_SETTEXT} 0 "STR:$4"
    !insertmacro _NovaT $4 "İleri" "Next"
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$4"

    FindWindow $0 "#32770" "" $HWNDPARENT
    SetCtlColors $0 0xEEF6FF 0x040C1D

    GetDlgItem $1 $0 1006 ; durum metni
    SendMessage $1 ${WM_SETFONT} $NovaFontBody 0
    SetCtlColors $1 0x9FD4FF 0x040C1D

    ; İlerleme çubuğu: kobalt mavisi (#4F8DFF -> BGR 0x00FF8D4F) / koyu lacivert (#0A1836 -> BGR 0x0036180A)
    GetDlgItem $4 $0 1004
    System::Call 'uxtheme::SetWindowTheme(p r4, w " ", w " ")'
    SendMessage $4 ${PBM_SETBARCOLOR} 0 0x00FF8D4F
    SendMessage $4 ${PBM_SETBKCOLOR}  0 0x0036180A

    GetDlgItem $2 $0 1027 ; Ayrıntıları göster düğmesi (görünürse sıkışmasın)
    SendMessage $2 ${WM_SETFONT} $NovaFontSmall 0
    !insertmacro _NovaDarkCtrl $2
    System::Call '*(i 0, i 0, i 0, i 0) p .r5'
    System::Call 'user32::GetWindowRect(p r2, p r5)'
    System::Call 'user32::MapWindowPoints(p 0, p r0, p r5, i 2)'
    System::Call '*$5(i .r6, i .r7, i .r8, i .r9)'
    System::Free $5
    IntOp $8 $8 - $6
    IntOp $8 $8 + 26
    IntOp $9 $9 - $7
    System::Call 'user32::MoveWindow(p r2, i r6, i r7, i r8, i r9, i 1)'

    GetDlgItem $3 $0 1016 ; ayrıntı listesi
    !insertmacro _NovaDarkCtrl $3
    SendMessage $3 ${WM_SETFONT} $NovaFontSmall 0
    SendMessage $3 ${LVM_SETBKCOLOR}     0 0x001D0C04
    SendMessage $3 ${LVM_SETTEXTBKCOLOR} 0 0x001D0C04
    SendMessage $3 ${LVM_SETTEXTCOLOR}   0 0x00FFF6EE

    System::Call 'user32::SetWindowPos(p $mui.Header.Image, p 1, i 0, i 0, i 0, i 0, i 0x0013)'
    System::Call 'user32::SetWindowPos(p $mui.Header.Text, p 0, i 0, i 0, i 0, i 0, i 0x0013)'
    System::Call 'user32::SetWindowPos(p $mui.Header.SubText, p 0, i 0, i 0, i 0, i 0, i 0x0013)'
    System::Call 'user32::RedrawWindow(p $HWNDPARENT, p 0, p 0, i 0x0185)'
  FunctionEnd

  Function NovaInstFilesLeave
    StrCpy $NovaInInstFiles "0"
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE NovaInstFilesPre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW NovaInstFilesShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE NovaInstFilesLeave
!macroend

; ============================================================================
; 5. SAYFA 5: Bitti (customFinishPage)
; ============================================================================
!macro customFinishPage
  AutoCloseWindow true
  Page custom NovaFinishCreate NovaFinishLeave

  Function NovaFinishCreate
    Call NovaEnterFullWindow

    ShowWindow $mui.Button.Back ${SW_HIDE}
    EnableWindow $mui.Button.Back 0
    ShowWindow $mui.Button.Cancel ${SW_HIDE}
    EnableWindow $mui.Button.Cancel 0
    EnableWindow $mui.Button.Next 1

    ; Bitir düğmesini sağ kenara hizala
    System::Call 'user32::MoveWindow(p $mui.Button.Next, i $NovaCancelLeft, i $NovaCancelTop, i $NovaBtnW, i $NovaBtnH, i 1)'

    !insertmacro _NovaT $0 "Bitir" "Finish"
    SendMessage $mui.Button.Next ${WM_SETTEXT} 0 "STR:$0"

    nsDialogs::Create 1044
    Pop $NovaDlg
    ${If} $NovaDlg == error
      Abort
    ${EndIf}
    SetCtlColors $NovaDlg 0xEEF6FF 0x040C1D

    !insertmacro _NovaLabel 142u 24u 174u 11u "NOVA  ${VERSION}" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x9FD4FF transparent

    ${If} $NovaState == "upgrade"
      !insertmacro _NovaT $1 "Güncelleme Bitti" "Update Complete"
    ${ElseIf} $NovaState == "same"
    ${OrIf} $NovaState == "partial"
      !insertmacro _NovaT $1 "Onarım Tamamlandı" "Repair Complete"
    ${Else}
      !insertmacro _NovaT $1 "Nova Hazır" "Nova Is Ready"
    ${EndIf}
    !insertmacro _NovaLabel 142u 38u 174u 24u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontHero 0
    SetCtlColors $0 0xEEF6FF transparent

    !insertmacro _NovaT $1 \
      "Nova ${VERSION} bilgisayarına kuruldu. İstersen hemen açabilir, istersen daha sonra kısayollarından başlatabilirsin." \
      "Nova ${VERSION} has been installed. You can launch it right away or start it later from your shortcuts."
    !insertmacro _NovaLabel 142u 68u 174u 36u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontBody 0
    SetCtlColors $0 0xC6DAF5 transparent

    ; "Nova'yı aç" onay kutusu (varsayılan işaretli)
    ${NSD_CreateCheckbox} 142u 114u 12u 12u ""
    Pop $NovaChkLaunch
    !insertmacro _NovaDarkCtrl $NovaChkLaunch
    SetCtlColors $NovaChkLaunch "" 0x040C1D
    ${If} $NovaOptLaunch == "1"
      ${NSD_Check} $NovaChkLaunch
    ${EndIf}
    ${NSD_OnClick} $NovaChkLaunch NovaOnLaunchToggle

    !insertmacro _NovaT $1 "Nova'yı aç" "Launch Nova"
    nsDialogs::CreateControl STATIC ${DEFAULT_STYLES}|${SS_LEFT}|${SS_NOPREFIX}|${SS_NOTIFY} ${WS_EX_TRANSPARENT} 157u 114u 158u 14u "$1"
    Pop $NovaLblLaunch
    SendMessage $NovaLblLaunch ${WM_SETFONT} $NovaFontSection 0
    SetCtlColors $NovaLblLaunch 0xEEF6FF transparent
    ${NSD_OnClick} $NovaLblLaunch NovaOnLaunchLabelClick

    !insertmacro _NovaT $1 "Kurulum klasörü:$\r$\n$INSTDIR" "Installed in:$\r$\n$INSTDIR"
    !insertmacro _NovaLabel 142u 144u 174u 30u "$1" $0
    SendMessage $0 ${WM_SETFONT} $NovaFontSmall 0
    SetCtlColors $0 0x8FA8CC transparent

    !insertmacro _NovaAttachBg "$PLUGINSDIR\nova-welcome.bmp"

    SendMessage $HWNDPARENT ${DM_SETDEFID} 1 0
    ${NSD_SetFocus} $mui.Button.Next

    nsDialogs::Show
    ${NSD_FreeImage} $NovaBgBmp
  FunctionEnd

  Function NovaOnLaunchToggle
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkLaunch $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $NovaOptLaunch "1"
    ${Else}
      StrCpy $NovaOptLaunch "0"
    ${EndIf}
  FunctionEnd

  Function NovaOnLaunchLabelClick
    Pop $0 ; nsDialogs denetimin HWND'sini yığına koyar
    ${NSD_GetState} $NovaChkLaunch $0
    ${If} $0 == ${BST_CHECKED}
      ${NSD_Uncheck} $NovaChkLaunch
    ${Else}
      ${NSD_Check} $NovaChkLaunch
    ${EndIf}
    Push $0
    Call NovaOnLaunchToggle
  FunctionEnd

  Function NovaFinishLeave
    !ifndef TEST_PREVIEW_MODE
      ${If} $NovaOptLaunch == "1"
        ${if} ${isUpdated}
          StrCpy $1 "--updated"
        ${else}
          StrCpy $1 ""
        ${endif}
        ${StdUtils.ExecShellAsUser} $0 "$appExe" "open" "$1"
      ${EndIf}
    !endif
  FunctionEnd
!macroend

; ============================================================================
; 6. Kısayol kurulumu ve kaldırıcı (kaynaktan çalışan Nova'ya dokunmaz)
; ============================================================================
!macro novaKisayol yol ad secenek
  ${If} ${secenek} == "1"
    ${ifNot} ${FileExists} "${yol}\Nova.lnk"
      CreateShortCut "${yol}\Nova.lnk" "$appExe" "" "$appExe" 0 "" "" "Nova - Personal AI Assistant"
      WinShell::SetLnkAUMI "${yol}\Nova.lnk" "${APP_ID}"
      WriteRegStr HKCU "Software\Nova" "${ad}" "1"
    ${else}
      ; Kısayol bizim kurulumumuzun kısayoluysa yeni konumu güncelle; yabancıya dokunma.
      ReadRegStr $R9 HKCU "Software\Nova" "${ad}"
      ${if} $R9 == "1"
        CreateShortCut "${yol}\Nova.lnk" "$appExe" "" "$appExe" 0 "" "" "Nova - Personal AI Assistant"
        WinShell::SetLnkAUMI "${yol}\Nova.lnk" "${APP_ID}"
      ${endIf}
    ${endIf}
  ${EndIf}
!macroend

!macro novaKisayolSil yol ad
  ReadRegStr $R9 HKCU "Software\Nova" "${ad}"
  ${if} $R9 == "1"
    WinShell::UninstShortcut "${yol}\Nova.lnk"
    Delete "${yol}\Nova.lnk"
  ${endIf}
!macroend

!macro customInstall
  !insertmacro novaKisayol "$DESKTOP" "Desktop" "$NovaOptDesktop"
  !insertmacro novaKisayol "$SMPROGRAMS" "StartMenu" "$NovaOptStartMenu"
  StrCpy $NovaInstallDone "1"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    !insertmacro novaKisayolSil "$DESKTOP" "Desktop"
    !insertmacro novaKisayolSil "$SMPROGRAMS" "StartMenu"
    DeleteRegKey HKCU "Software\Nova"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APP_ID}"
  ${endIf}
!macroend
