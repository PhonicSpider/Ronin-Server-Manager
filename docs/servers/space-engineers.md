# Space Engineers

This page takes you from nothing to a running Space Engineers server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server. **RSM must be run as Administrator for this game.**

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Space Engineers**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `298740`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Space Engineers**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`DedicatedServer64\SpaceEngineersDedicated.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Set up the world with the game's own tool first: run `SpaceEngineersDedicated.exe` once by hand, create your world, start it, add any mods and wait until the window says `Game is Ready`. Then close it.
2. In that tool, make sure the **Remote API** is turned on, and copy its port and security key.
3. Note the folder the tool used to keep the world (the instance folder). It is usually under `C:\ProgramData\SpaceEngineersDedicated`. Put it after `-path` in the arguments, and in the log box.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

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

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console says `Game ready...`.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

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
