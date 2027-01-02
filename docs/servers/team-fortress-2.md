![Team Fortress 2 logo](../assets/images/games/tf2Logo.png){ width="96" }

# Team Fortress 2

This page takes you from nothing to a running Team Fortress 2 server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Works, with one known problem"
    Tested on a real server. One known problem: changing map while running crashed the server on the test computer.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Team Fortress 2**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 24) |
    | Map | The first map |
    | Steam server token | Only needed for friends outside your home. The **Get a token** button opens the free Steam page where you make one |

4. Click **Create server**.

![The setup form for Team Fortress 2](../assets/images/app/quick-team-fortress-2.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `srcds.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27015 | UDP | Yes |
| RCON | 27015 (TCP) | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** button. In the command box: `say hello`, `status`.

### Shutting down

Click **Shutdown**. RSM sends `quit`. Use **Force Kill** only if the server is frozen: it closes without saving.

## Plugins

![The Mods tab with SourceMod and three plugins](../assets/images/app/mods-plugins.png)

!!! info "Needs Server Manager 1.12.57 or newer"

Open the server, then **Mods**.

1. Stop the server and select **Add SourceMod**. It is downloaded with Metamod:Source, which it runs on, from their GitHub pages.
2. Download the plugins you want, then select **Add plugin file** and choose the `.smx` files.
3. **Remove** sends a plugin to the Recycle Bin.

- A plugin is a program that runs on your PC. Add only ones you trust.
- **Remove SourceMod** keeps your plugins and settings.
- SourceMod's own plugins are not listed. A new plugin loads at the next map change.

When a newer SourceMod is out, the **Mods** tab shows an **Update** button (Server Manager 1.12.57 or newer). Stop the server first. Your plugins and settings stay.

## If something goes wrong

??? question "The server closes when the map changes"
    This happened on the test computer with both `changelevel` and `map`, inside a file belonging to its Steam install. The fault is in the `steamclient.dll` of the Steam program installed on the computer.

    - Home network only: add `+sv_lan 1` to the end of the arguments. In testing, the map then changed without crashing. Players outside your home cannot join in this mode.
    - Internet server: pick the map with `+map` in the arguments and restart the server instead of changing map.

??? question "Commands fail or the player count is blank"
    The password in `server.cfg` and the **RCON Password** box must match. Keep `-usercon` and `0.0.0.0` in the arguments.

??? question "Friends cannot find the server"
    A public server needs a Steam token (the box on the setup form) and the router port opened.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Team Fortress 2 and its artwork, logos and other assets belong to Valve. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
