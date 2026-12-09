Unicode true
!include MUI2.nsh
Name "나만의 PDF"
OutFile "out/NamanPDF_Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\NamanPDF"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\NamanPDF.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\NamanPDF"
!macro CLOSED
  retry:
  IfFileExists "$INSTDIR\NamanPDF.exe" 0 ok
  ClearErrors
  FileOpen $0 "$INSTDIR\NamanPDF.exe" a
  IfErrors 0 free
  MessageBox MB_RETRYCANCEL "나만의 PDF가 실행 중입니다. 프로그램을 닫고 다시 시도를 눌러 주세요." IDRETRY retry
  Abort
  free:
  FileClose $0
  ok:
!macroend
Section
  !insertmacro CLOSED
  RMDir /r "$INSTDIR\resources\app"
  SetOutPath "$INSTDIR"
  File /r "win\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\나만의 PDF.lnk" "$INSTDIR\NamanPDF.exe"
  CreateShortCut "$SMPROGRAMS\나만의 PDF.lnk" "$INSTDIR\NamanPDF.exe"
  WriteRegStr HKCU "Software\Classes\NamanPDF.Document" "" "PDF 문서"
  WriteRegStr HKCU "Software\Classes\NamanPDF.Document\DefaultIcon" "" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "Software\Classes\NamanPDF.Document\shell\open\command" "" '"$INSTDIR\NamanPDF.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "NamanPDF.Document" ""
  WriteRegStr HKCU "Software\NamanPDF\Capabilities" "ApplicationName" "나만의 PDF"
  WriteRegStr HKCU "Software\NamanPDF\Capabilities" "ApplicationDescription" "광고 없는 PDF 프로그램"
  WriteRegStr HKCU "Software\NamanPDF\Capabilities\FileAssociations" ".pdf" "NamanPDF.Document"
  WriteRegStr HKCU "Software\RegisteredApplications" "NamanPDF" "Software\NamanPDF\Capabilities"
  WriteRegStr HKCU "${UN}" "DisplayName" "나만의 PDF"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
Section Uninstall
  !insertmacro CLOSED
  Delete "$DESKTOP\나만의 PDF.lnk"
  Delete "$SMPROGRAMS\나만의 PDF.lnk"
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.*"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Classes\NamanPDF.Document"
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "NamanPDF.Document"
  DeleteRegKey HKCU "Software\NamanPDF"
  DeleteRegValue HKCU "Software\RegisteredApplications" "NamanPDF"
  DeleteRegKey HKCU "${UN}"
SectionEnd
