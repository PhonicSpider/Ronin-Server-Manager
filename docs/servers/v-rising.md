# V Rising

This page takes you from nothing to a running V Rising server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, commands and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **V Rising**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `1829350`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **V Rising**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`VRisingServer.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Do not edit the files in `VRisingServer_Data\StreamingAssets\Settings`: updates replace them. Make a folder called `Settings` in the server folder and copy `ServerHostSettings.json` and `ServerGameSettings.json` into it.
2. In your copy of `ServerHostSettings.json`, set `Name`, and inside `Rcon` set `"Password"` to a password of your choice.
3. Type that same password in the **RCON Password** box.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for V Rising](../assets/images/app/add-v-rising.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `25575` |
| RCON Password | The password from the `Rcon` section |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console shows the world loading and then settles down.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 9876 | UDP | Yes |
| Query port | 9877 | UDP | Yes |
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

In the command box: `announce hello`, `help`, `version`, `time`. The game has no command that lists players, so there is no player count.

### Shutting down

Click **Shutdown**. RSM sends `shutdown 1`. The server saves and closes about a minute later. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console is empty"
    Keep `-logFile` in the arguments and point the log box at the same file.

??? question "Commands do nothing"
    Keep `-rconEnabled true` in the arguments, and check the password matches.

More help: [Troubleshooting](../troubleshooting.md).
