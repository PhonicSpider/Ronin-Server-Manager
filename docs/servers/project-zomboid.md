# Project Zomboid

This page takes you from nothing to a running Project Zomboid server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count, save and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Project Zomboid**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `380870`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Project Zomboid**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`jre64\bin\java.exe (a copy of Java that comes with the server)`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. On the Add screen, change `changeme` after `-adminpassword` in the **Launch Arguments** box.
2. Start the server once and shut it down. Its settings are **not** in the server folder. Open `C:\Users\YourName\Zomboid\Server\pzserver.ini` in Notepad and set `RCONPort=27015` and `RCONPassword=ChooseAPassword`.
3. In RSM, click the gear next to the server, choose **Edit Launch Settings**, and enter that port and password.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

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

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console says the server has started. The first start creates the world.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game ports | 16261 and 16262 | UDP | Yes |
| RCON | 27015 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save** buttons. In the command box: `servermsg "hello"` or `help`.

### Shutting down

Click **Shutdown**. RSM types `quit`, which saves. Java can stay open afterwards, so RSM closes it after 30 seconds. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "No player count"
    The port and password in RSM must match `pzserver.ini`, and the server must have been restarted since you set them.

More help: [Troubleshooting](../troubleshooting.md).
