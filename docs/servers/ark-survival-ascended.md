![ARK: Survival Ascended logo](../assets/images/games/arkAscendedLogo.png){ width="96" }

# ARK: Survival Ascended

This page takes you from nothing to a running ARK: Survival Ascended server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, commands, player count, save and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **ARK: Survival Ascended**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. No spaces. Leave it empty for none |
    | Max players | How many can play at once (starts at 20) |
    | Map | The world to play |

4. Click **Create server**.

![The setup form for ARK: Survival Ascended](../assets/images/app/quick-ark-survival-ascended.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

A folder you already had starts on the map it has a save for.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `ShooterGame\Binaries\Win64\ArkAscendedServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| Peer port | 7778 | UDP | Yes |
| Query port | 27015 | UDP | Yes |
| RCON | 27020 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save World** buttons. In the command box you can type `ServerChat hello` or `DestroyWildDinos`.

### Shutting down

Click **Shutdown**. RSM saves the world, then shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

!!! warning "Wait for ARK to finish loading"
    ARK takes about 2 to 3 minutes to load after **Launch**, and cannot save until it has. It is loaded when the console says **advertising for join** (the line "has successfully started!" comes much earlier). If you press **Shutdown** or **Stop All** before that, Server Manager 1.12.9-beta or newer asks first, because shutting down then closes it without saving. A shutdown or restart from Citadel, the API or a schedule does not ask. Saving at shutdown needs Server Manager 1.12.8-beta or newer.

!!! warning "Do not close ARK's own window"
    ARK opens a console window of its own. Closing it stops the server at once without saving, and Server Manager records a crash. Stop the server with **Shutdown** instead.

## If something goes wrong

??? question "Buttons do nothing"
    Check that the password box is not empty. A password with spaces or `?` in it is refused, and commands only work once the server has finished loading.

??? question "The console stays empty"
    Keep `-forcelogflush` in the arguments, and point the log box at the file `ShooterGame.log`, not at the folder.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    ARK: Survival Ascended and its artwork, logos and other assets belong to Studio Wildcard, Snail Games and their development partners. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
