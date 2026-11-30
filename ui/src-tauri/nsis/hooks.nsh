!include "nsDialogs.nsh"

Var DeleteToolchainsDialog
Var DeleteToolchainsCheckbox
Var DeleteToolchainsState

; Custom uninstaller page (shown only during interactive uninstall, skipped on silent/update)
UninstPage custom un.ToolchainCleanupPageCreate un.ToolchainCleanupPageLeave

Function un.ToolchainCleanupPageCreate
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "Optional Toolchain Cleanup" "Choose whether to remove downloaded EDA & ESP32 toolchains."
  nsDialogs::Create 1018
  Pop $DeleteToolchainsDialog
  ${If} $DeleteToolchainsDialog == error
    Abort
  ${EndIf}

  ${NSD_CreateLabel} 0 0 100% 24u "OpenFPGA-ESP may have downloaded Yosys / OSS CAD Suite, GHDL, and isolated Python/PlatformIO toolchains into your local AppData folder."
  Pop $0

  ; Checkbox is unchecked by default ($DeleteToolchainsState = 0)
  ${NSD_CreateCheckBox} 0 32u 100% 24u "Delete downloaded Yosys, GHDL, and PlatformIO toolchain files (%LOCALAPPDATA%\OpenFPGA-ESP\toolchains)"
  Pop $DeleteToolchainsCheckbox
  StrCpy $DeleteToolchainsState 0
  ${NSD_SetState} $DeleteToolchainsCheckbox ${BST_UNCHECKED}

  nsDialogs::Show
FunctionEnd

Function un.ToolchainCleanupPageLeave
  ${NSD_GetState} $DeleteToolchainsCheckbox $DeleteToolchainsState
FunctionEnd

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteToolchainsState = ${BST_CHECKED}
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RmDir /r "$LOCALAPPDATA\OpenFPGA-ESP\toolchains"
    RmDir "$LOCALAPPDATA\OpenFPGA-ESP"
  ${EndIf}
!macroend
