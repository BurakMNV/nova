Option Explicit

Const PanelUrl = "http://127.0.0.1:4545/"
Const ChromeKey = "\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe\"

Dim shell, files, scripts, root, chrome
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
scripts = files.GetParentFolderName(WScript.ScriptFullName)
root = files.GetParentFolderName(scripts)
chrome = FindChrome()

If chrome = "" Then Fail "Google Chrome bulunamad" & ChrW(305) & "."
If Not ServerReady() Then
    If Not StartServer() Then Fail "Orkestra sunucusu ba" & ChrW(351) & "lat" & ChrW(305) & "lamad" & ChrW(305) & "."
End If
If Not OpenPanel(chrome) Then Fail "Orkestra penceresi a" & ChrW(231) & ChrW(305) & "lamad" & ChrW(305) & "."

Function FindChrome()
    Dim hive, candidate
    FindChrome = ""
    On Error Resume Next
    For Each hive In Array("HKCU", "HKLM")
        candidate = ""
        candidate = shell.RegRead(hive & ChromeKey)
        If files.FileExists(candidate) Then
            FindChrome = candidate
            Exit Function
        End If
    Next
    candidate = shell.ExpandEnvironmentStrings("%ProgramFiles%\Google\Chrome\Application\chrome.exe")
    If files.FileExists(candidate) Then FindChrome = candidate
End Function

Function ServerReady()
    Dim request
    ServerReady = False
    On Error Resume Next
    Set request = CreateObject("WinHttp.WinHttpRequest.5.1")
    request.SetProxy 1
    request.SetTimeouts 400, 400, 400, 400
    request.Open "GET", PanelUrl & "api/durum", False
    request.Option(6) = False
    request.Send
    If Err.Number = 0 Then ServerReady = (request.Status = 200)
End Function

Function StartServer()
    Dim wscriptPath, result
    StartServer = False
    On Error Resume Next
    wscriptPath = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\wscript.exe")
    result = shell.Run(Quote(wscriptPath) & " //B //NoLogo " & Quote(files.BuildPath(scripts, "orkestra-sunucu.vbs")), 0, True)
    If Err.Number = 0 Then StartServer = (result = 0)
End Function

Function OpenPanel(chromePath)
    Dim powershell, command, result
    OpenPanel = False
    On Error Resume Next
    powershell = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe")
    command = Quote(shell.ExpandEnvironmentStrings("%SystemRoot%\System32\conhost.exe")) & " --headless " & Quote(powershell) & " -NoProfile -NonInteractive -ExecutionPolicy Bypass -File " & _
        Quote(files.BuildPath(scripts, "orkestra-pencere.ps1")) & " -Chrome " & Quote(chromePath)
    result = shell.Run(command, 0, True)
    If Err.Number = 0 Then OpenPanel = (result = 0)
End Function

Function Quote(value)
    Quote = """" & value & """"
End Function

Sub Fail(message)
    MsgBox message & vbCrLf & vbCrLf & "Sunucu g" & ChrW(252) & "nl" & ChrW(252) & ChrW(287) & ChrW(252) & vbCrLf & _
        files.BuildPath(root, "data\sunucu.err.log"), vbExclamation, "Orkestra"
    WScript.Quit 1
End Sub
