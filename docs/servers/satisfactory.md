![Satisfactory logo](../assets/images/games/satisfactoryLogo.png){ width="96" }

# Satisfactory

This page takes you from nothing to a running Satisfactory server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, player count and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Satisfactory**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Name shown in Server Manager | Only used in RSM. The in-game name is set when you claim the server |

4. Click **Create server**.

![The setup form for Satisfactory](../assets/images/app/quick-satisfactory.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

Satisfactory is set up from inside the game: the **Ready to play** screen lists the steps to claim the server. Claim it soon, because the first person to do so owns it. Saves are kept in a `userdata` folder inside the server folder.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `Engine\Binaries\Win64\FactoryServer-Win64-Shipping-Cmd.exe`.

## Adding a server you already have

A server you set up before keeps its saves somewhere of its own, so **Add Existing Files** shows the full settings screen instead of the short form. Click **+ Add New Server**, **Add Existing Files**, pick the game, then browse to the server folder and click **Next**.

![The Add screen for Satisfactory](../assets/images/app/add-satisfactory.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| API Port | `7777` |
| Admin/Client Password | Leave empty the first time |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| API | 7777 | TCP | Yes |
| Reliable messaging | 8888 | TCP | Yes |

## Using your server

### Commands

No typed commands. Manage the server from the game's Server Manager.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Friends see the server but time out"
    Port `8888` (TCP) is missing from your router or firewall.

??? question "Do not choose `FactoryServer.exe`"
    It is only a launcher and cannot be shut down safely.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Satisfactory and its artwork, logos and other assets belong to Coffee Stain Studios and Coffee Stain Publishing. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
