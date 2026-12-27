![Space Engineers logo](../assets/images/games/seLogo.png){ width="96" }

# Space Engineers

This page takes you from nothing to a running Space Engineers server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server. **RSM must be run as Administrator for this game.**

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Space Engineers**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 8) |
    | Starting world | The scenario a new world is made from |

4. Click **Create server**.

![The setup form for Space Engineers](../assets/images/app/quick-space-engineers.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join. Space Engineers also needs RSM to be running as Administrator for commands and shutdown.

RSM writes the settings file in an `Instance` folder inside the server folder, turns the Remote API on and gives it a key of its own. You do not need the game's settings tool.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `DedicatedServer64\SpaceEngineersDedicated.exe`.

## Adding a server you already have

A server you set up before keeps its saves somewhere of its own, so **Add Existing Files** shows the full settings screen instead of the short form. Click **+ Add New Server**, **Add Existing Files**, pick the game, then browse to the server folder and click **Next**.

1. Set up the world with the game's own tool first: run `SpaceEngineersDedicated.exe` once by hand, create your world, start it, add any mods and wait until the window says `Game is Ready`. Then close it.
2. In that tool, make sure the **Remote API** is turned on, and copy its port and security key.
3. Note the folder the tool used to keep the world (the instance folder). It is usually under `C:\ProgramData\SpaceEngineersDedicated`. Put it after `-path` in the arguments, and in the log box.

![The Add screen for Space Engineers](../assets/images/app/add-space-engineers.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| API Port | The Remote API port, normally `8080` |
| Remote Security Key | Copied from the Remote API setting |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-path "..."` | Your instance folder |
| `-console` | Keep this |
| `-ignorelastsession` | Skips the pop-up after a crash |

Click **Add to RSM**. Your server now appears in the list on the left.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27016 | UDP | Yes |
| Steam port | 8766 | UDP | Yes |
| Remote API | 8080 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

Buttons for **Save World**, **Server Status**, **List Players**, **List Grids**, **Floating Objects** and **Commands**. You can also type:

| Type this | What it does |
| :--- | :--- |
| `save`, `status`, `players` | Save, show server health, list players |
| `grids`, `floating`, `characters`, `asteroids` | List what is in the world, with id numbers |
| `delete grid <id>` (also `floating`, `asteroid`) | Remove one item |
| `clear floating` | Remove every floating object |
| `stop grid <id>` (also `floating`, `character`) | Stop it moving |
| `power on <gridId>` or `power off <gridId>` | Switch a grid's power |
| `say <message>`, `chat` | Send or read chat |
| `kick`, `ban`, `unban`, `promote`, `demote` then a Steam ID | Manage players |

### Shutting down

Click **Shutdown**. RSM saves the world and stops it. The program can stay open afterwards, so RSM closes it after 60 seconds. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "No player count, or Shutdown does not work"
    The Remote API must be on, the port and key must match, and RSM must be running as Administrator.

??? question "A second server will not start"
    Each one needs its own instance folder, game port, Steam port and Remote API port. Change them in the game's settings tool.

??? question "Buttons for one server act on the other"
    Both use the same Remote API port (the tool suggests `8080` every time). Give the second one `8081` in the game's settings tool and in **Edit Launch Settings** in RSM, then restart it.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Space Engineers and its artwork, logos and other assets belong to Keen Software House. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
