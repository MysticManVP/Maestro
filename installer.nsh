!macro customInstall
  nsExec::ExecToStack '"$SYSDIR\where.exe" codex'
  Pop $0
  Pop $1
  nsExec::ExecToStack '"$SYSDIR\where.exe" claude'
  Pop $2
  Pop $3
  nsExec::ExecToStack '"$SYSDIR\where.exe" agy'
  Pop $4
  Pop $5
  ${If} $0 != 0
  ${OrIf} $2 != 0
  ${OrIf} $4 != 0
    MessageBox MB_OK "Some agent CLIs were not detected on PATH. Open Connections in Maestro to install missing tools or use a local model." /SD IDOK
  ${EndIf}
!macroend
