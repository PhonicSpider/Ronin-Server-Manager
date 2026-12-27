![V Rising logo](../assets/images/games/vRisingLogo.png){ width="96" }

# V Rising

This page takes you from nothing to a running V Rising server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, commands and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **V Rising**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 40) |

4. Click **Create server**.

![The setup form for V Rising](../assets/images/app/quick-v-rising.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

A new server keeps its saves in a `save-data` folder inside the server folder.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `VRisingServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 9876 | UDP | Yes |
| Query port | 9877 | UDP | Yes |
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

In the command box: `announce hello`, `help`, `version`, `time`. The game has no command that lists players, so there is no player count.

### Shutting down

Click **Shutdown**. RSM sends `shutdown 1`. The server saves and closes about a minute later. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console is empty"
    Keep `-logFile` in the arguments and point the log box at the same file.

??? question "Commands do nothing"
    Keep `-rconEnabled true` in the arguments, and check the password matches.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    V Rising and its artwork, logos and other assets belong to Stunlock Studios. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
