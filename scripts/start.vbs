' Arranca el servidor de Noche de Golpe sin ventana y lo relanza si se cae. Salida en server.log.
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell") : Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = dir
sh.Run "cmd /c for /L %i in (0,0,1) do (""C:\Program Files\nodejs\node.exe"" --import tsx server/index.ts >> server.log 2>&1 & ping -n 4 127.0.0.1 >nul)", 0, False
