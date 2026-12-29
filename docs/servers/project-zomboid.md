![Project Zomboid logo](../assets/images/games/pzLogo.png){ width="96" }

# Project Zomboid

This page takes you from nothing to a running Project Zomboid server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count, save and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Project Zomboid**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 16) |

4. Click **Create server**.

![The setup form for Project Zomboid](../assets/images/app/quick-project-zomboid.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

Everything, saves included, is kept inside the server folder.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `jre64\bin\java.exe (a copy of Java that comes with the server)`.

## Adding a server you already have

A server you set up before keeps its saves somewhere of its own, so **Add Existing Files** shows the full settings screen instead of the short form. Click **+ Add New Server**, **Add Existing Files**, pick the game, then browse to the server folder and click **Next**.

![The Add screen for Project Zomboid](../assets/images/app/add-project-zomboid.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `27015` |
| RCON Password | The `RCONPassword` from `pzserver.ini` (can be filled in later) |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-Xms4g -Xmx8g` | Memory at start and at most. Use smaller numbers if your computer has less than 16 GB |
| `-servername "pzserver"` | Name of the save and settings files |
| `-port 16261` | Game port |

Click **Add to RSM**. Your server now appears in the list on the left.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game ports | 16261 and 16262 | UDP | Yes |
| RCON | 27015 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save** buttons. In the command box: `servermsg "hello"` or `help`.

### Shutting down

Click **Shutdown**. RSM types `quit`, which saves. Java can stay open afterwards, so RSM closes it after 30 seconds. Use **Force Kill** only if the server is frozen: it closes without saving.

## Adding mods

Stop the server, open the **Mods** tab and click **Add mod**.

1. Under **Source**, choose **Steam Workshop**, then paste the number at the end of the mod's Workshop page address.
2. In **Mod ID**, type the Mod ID written at the bottom of that page. Separate several with `;`.
3. Click **Add**, then start the server.

Many mods need another mod. Add the one it requires the same way, or the game leaves both out. Friends get the mods automatically when they join.

## If something goes wrong

??? question "No player count"
    The port and password in RSM must match `pzserver.ini`, and the server must have been restarted since you set them.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Project Zomboid and its artwork, logos and other assets belong to The Indie Stone. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
