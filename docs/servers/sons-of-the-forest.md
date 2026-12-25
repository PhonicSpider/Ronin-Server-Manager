# Sons of the Forest

This page takes you from nothing to a running Sons of the Forest server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console and safe shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Sons of the Forest**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `2465200`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Sons of the Forest**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`SonsOfTheForestDS.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. In the **Launch Arguments** box, change the name after `-name`.
2. The first start only creates the settings files and asks to be restarted. Start it a second time. The files are in `C:\Users\YourName\AppData\LocalLow\Endnight\SonsOfTheForestDS`.
3. Playing only on your home network? In `dedicatedserver.cfg` set `SkipNetworkAccessibilityTest` to `true`, otherwise the server can wait forever at "Testing public accessibility".

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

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

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console shows the server has loaded the save.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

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
