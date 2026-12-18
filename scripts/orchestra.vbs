Option Explicit
' Nova · Personal AI Assistant başlatıcısı (Nova.Panel).
Dim shell, files, root, uygulama, electron
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
root = files.GetParentFolderName(files.GetParentFolderName(WScript.ScriptFullName))
uygulama = files.BuildPath(root, "uygulama")
electron = files.BuildPath(uygulama, "node_modules\electron\dist\electron.exe")
If Not files.FileExists(electron) Then
    MsgBox "Nova uygulamas" & ChrW(305) & " kurulu de" & ChrW(287) & "il: " & electron, vbCritical, "Nova · Personal AI Assistant"
    WScript.Quit 1
End If
shell.Run Chr(34) & electron & Chr(34) & " " & Chr(34) & uygulama & Chr(34), 1, False
