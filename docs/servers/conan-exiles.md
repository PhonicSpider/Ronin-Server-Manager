![Conan Exiles logo](../assets/images/games/conanLogo.png){ width="96" }

# Conan Exiles

This page takes you from nothing to a running Conan Exiles server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Conan Exiles**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 40) |
    | Map | The Exiled Lands, or Isle of Siptah for players who own it |

4. Click **Create server**.

![The setup form for Conan Exiles](../assets/images/app/quick-conan-exiles.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `ConanSandbox\Binaries\Win64\ConanSandboxServer-Win64-Shipping.exe`.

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
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** button. In the command box, type commands in lower case, for example `broadcast hello` or `help`.

### Shutting down

Click **Shutdown**. RSM sends `shutdown`, which saves first. The program can stay open afterwards, so RSM closes it after 45 seconds. There is no separate save command: the game saves by itself. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Buttons do nothing or there is no player count"
    Check `RconEnabled=1` is in `Game.ini`, the password matches, and you restarted the server after adding it.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Conan Exiles and its artwork, logos and other assets belong to Funcom and Inflexion Games. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
