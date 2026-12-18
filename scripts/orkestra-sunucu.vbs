Option Explicit

Dim shell, files, scripts, powershell, command, result
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
scripts = files.GetParentFolderName(WScript.ScriptFullName)
powershell = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe")
command = """" & shell.ExpandEnvironmentStrings("%SystemRoot%\System32\conhost.exe") & """ --headless """ & powershell & """ -NoProfile -NonInteractive -ExecutionPolicy Bypass -File """ & _
    files.BuildPath(scripts, "baslat.ps1") & """ -SadeceSunucu"

On Error Resume Next
result = shell.Run(command, 0, True)
If Err.Number <> 0 Then WScript.Quit 1
WScript.Quit result
