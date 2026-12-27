![Valheim logo](../assets/images/games/valheimLogo.png){ width="96" }

# Valheim

![Valheim](../assets/images/banners/valheim.jpg)

<small>Image from Iron Gate's press kit.</small>

This page takes you from nothing to a running Valheim server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console and safe shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Valheim**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. RSM makes one up for you. Change it, or clear the box for no password. If you set one it needs at least 5 characters and must not be part of the server or world name |
    | World name | The world to play. A new name makes a new world |

4. Click **Create server**.

![The setup form for Valheim](../assets/images/app/quick-valheim.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in under a minute. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `valheim_server.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game ports | 2456 to 2458 | UDP | Yes |

## Using your server

### Commands

The game has no server commands, so RSM cannot show a player count. Admin commands are used from inside the game.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would, which saves the world. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console is empty"
    If you changed the arguments by hand, keep `-logFile` (capital F) in them.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Valheim and its artwork, logos and other assets belong to Iron Gate and Coffee Stain Publishing. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
