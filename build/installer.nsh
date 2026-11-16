; Folio — custom NSIS macros
; electron-builder runs !macro customInstall after its own generated code and
; !macro customUnInstall before it, so the ProgId registered by its FileAssociation
; template already exists when our code runs.

!macro customInstall
  ; ProgId that electron-builder auto-generates from appId + ext.
  !define FOLIO_PROGID "com.folio.app.pdf"
  !define FOLIO_CAP_KEY "Software\Folio\Capabilities"

  ; Register as a "Registered Application" so the app appears in
  ; Windows Settings → Apps → Default apps.
  WriteRegStr HKCU "Software\RegisteredApplications" \
    "Folio" "${FOLIO_CAP_KEY}"

  WriteRegStr HKCU "${FOLIO_CAP_KEY}" \
    "ApplicationName" "Folio"
  WriteRegStr HKCU "${FOLIO_CAP_KEY}" \
    "ApplicationIcon" "$appExe,0"
  WriteRegStr HKCU "${FOLIO_CAP_KEY}" \
    "ApplicationDescription" "View, edit, fill, sign and redact PDF documents"

  ; File and MIME type associations shown in the Default apps selector.
  WriteRegStr HKCU "${FOLIO_CAP_KEY}\FileAssociations" \
    ".pdf" "${FOLIO_PROGID}"
  WriteRegStr HKCU "${FOLIO_CAP_KEY}\MimeAssociations" \
    "application/pdf" "${FOLIO_PROGID}"

  ; Notify the Windows shell that associations changed.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "Folio"
  DeleteRegKey   HKCU "Software\Folio"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, i 0, i 0)'
!macroend
