![Sons of the Forest logo](../assets/images/games/sotfLogo.png){ width="96" }

# Sons of the Forest

This page takes you from nothing to a running Sons of the Forest server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console and safe shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Sons of the Forest**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 8) |

4. Click **Create server**.

![The setup form for Sons of the Forest](../assets/images/app/quick-sons-of-the-forest.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

Saves are kept in a `userdata` folder inside the server folder.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `SonsOfTheForestDS.exe`.

## Adding a server you already have

A server you set up before keeps its saves somewhere of its own, so **Add Existing Files** shows the full settings screen instead of the short form. Click **+ Add New Server**, **Add Existing Files**, pick the game, then browse to the server folder and click **Next**.

![The Add screen for Sons of the Forest](../assets/images/app/add-sons-of-the-forest.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-name "My Server"` | The name players see |
| `-maxplayers 8` | Player limit |
| `-saveslot 1` | Which save to use |

Click **Add to RSM**. Your server now appears in the list on the left.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 8766 | UDP | Yes |
| Query port | 27016 | UDP | Yes |
| Save sync | 9700 | UDP | Yes |

## Using your server

### Commands

The game has no remote commands and RSM cannot show a player count.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would, so it saves. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "It says it could not find an open port"
    Another server is using one of the ports. Space Engineers uses `27016` too: change `-queryport`.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Sons of the Forest and its artwork, logos and other assets belong to Endnight Games and Newnight. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
