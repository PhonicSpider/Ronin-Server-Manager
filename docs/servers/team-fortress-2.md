# Team Fortress 2

This page takes you from nothing to a running Team Fortress 2 server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Works, with one known problem"
    Tested on a real server. One known problem: changing map while running crashed the server on the test computer.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Team Fortress 2**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `232250`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Team Fortress 2**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`srcds.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Choose a password for remote control (RCON). On the Add screen, type into the `server.cfg` box (file `tf\cfg\server.cfg`):

    ```
    hostname "My Server"
    rcon_password "choose-a-password"
    ```
2. Type the same password in the **RCON Password** box.
3. Only for a public server: create a free [Steam game server token](https://steamcommunity.com/dev/managegameservers) and add `+sv_setsteamaccount YourToken` to the end of the arguments. Keep the token private.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Team Fortress 2](../assets/images/app/add-team-fortress-2.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `27015` |
| RCON Password | The `rcon_password` from `server.cfg` |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `+maxplayers 24` | Player limit |
| `+map ctf_2fort` | First map |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console shows the map loading and then goes quiet.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27015 | UDP | Yes |
| RCON | 27015 (TCP) | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** button. In the command box: `say hello`, `status`.

### Shutting down

Click **Shutdown**. RSM sends `quit`. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The server closes when the map changes"
    This happened on the test computer with both `changelevel` and `map`, inside a file belonging to its Steam install. The fault is in the `steamclient.dll` of the Steam program installed on the computer.

    - Home network only: add `+sv_lan 1` to the end of the arguments. In testing, the map then changed without crashing. Players outside your home cannot join in this mode.
    - Internet server: pick the map with `+map` in the arguments and restart the server instead of changing map.

??? question "Commands fail or the player count is blank"
    The password in `server.cfg` and the **RCON Password** box must match. Keep `-usercon` and `0.0.0.0` in the arguments.

??? question "Friends cannot find the server"
    A public server needs a Steam token (see step 2) and the router port opened (step 5).

More help: [Troubleshooting](../troubleshooting.md).
