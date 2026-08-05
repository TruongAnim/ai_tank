@echo off
REM ==================================================================================
REM Run one match on Windows: server + Observer + the two bots in the Arena folder.
REM Put your bots in Arena as P1.* and P2.* (.js, .py, .exe or .jar), then run this.
REM ==================================================================================

pushd "%~dp0.."

start "Tank Server" node Server\Server.js -h 127.0.0.1 -p 3011 -k 30 11 -r Server\Replay\Last.glr

REM The Observer needs to be served over http, opening the file directly is blocked.
start "Tank Observer Web" python -m http.server 8765 --bind 127.0.0.1
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8765/Observer/index.html
timeout /t 2 /nobreak >nul

pushd Arena

IF EXIST P1.exe (
	start "Bot 1 C++" cmd /c call P1.exe -h 127.0.0.1 -p 3011 -k 30
) ELSE IF EXIST P1.js (
	start "Bot 1 Javascript" node P1.js -h 127.0.0.1 -p 3011 -k 30
) ELSE IF EXIST P1.py (
	start "Bot 1 Python" python P1.py -h 127.0.0.1 -p 3011 -k 30
) ELSE IF EXIST P1.jar (
	IF EXIST tyrus-standalone-client-1.10.jar (
		start "Bot 1 Java" cmd /c call java -jar P1.jar -h 127.0.0.1 -p 3011 -k 30
	) ELSE (
		echo tyrus-standalone-client-1.10.jar missing. Please copy it to the Arena folder.
	)
) ELSE (
	echo No P1 bot found in the Arena folder. See Arena\README.md.
)

IF EXIST P2.exe (
	start "Bot 2 C++" cmd /c call P2.exe -h 127.0.0.1 -p 3011 -k 11
) ELSE IF EXIST P2.js (
	start "Bot 2 Javascript" node P2.js -h 127.0.0.1 -p 3011 -k 11
) ELSE IF EXIST P2.py (
	start "Bot 2 Python" python P2.py -h 127.0.0.1 -p 3011 -k 11
) ELSE IF EXIST P2.jar (
	IF EXIST tyrus-standalone-client-1.10.jar (
		start "Bot 2 Java" cmd /c call java -jar P2.jar -h 127.0.0.1 -p 3011 -k 11
	) ELSE (
		echo tyrus-standalone-client-1.10.jar missing. Please copy it to the Arena folder.
	)
) ELSE (
	echo No P2 bot found in the Arena folder. See Arena\README.md.
)

popd
popd
