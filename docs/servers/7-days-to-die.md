# 7 Days to Die

This page takes you from nothing to a running 7 Days to Die server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server, with crossplay turned off (see "If something goes wrong").

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **7 Days to Die**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `294420`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **7 Days to Die**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`7DaysToDieServer.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Open `serverconfig.xml` (in the server folder, or in the box on the Add screen). Set `ServerName` to the name players should see, and `ServerPassword` if you want only friends to join.
2. Leave `TelnetEnabled` set to `true`. Telnet is how RSM sends commands to the game. `TelnetPort` is normally `8081`. With `TelnetPassword` empty, only this computer can use it, which is what you want.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for 7 Days to Die](../assets/images/app/add-7-days-to-die.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| Telnet Port | `8081`, the same as `TelnetPort` in `serverconfig.xml` |
| Telnet Password | Leave empty unless you set `TelnetPassword` |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console shows the world loading. The first start creates the world and can take several minutes.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 26900 | TCP and UDP | Yes |
| Extra game ports | 26901 to 26903 | UDP | Yes |
| Telnet | 8081 | Only used on this computer | **No**, keep it closed |
| Control panel | 8080 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save** buttons. In the command box you can also type `say "hello"`, `gettime` or `help`.

### Shutting down

Click **Shutdown**. RSM saves the world and shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console stays empty"
    The Arguments box must contain `-logfile` followed by the same file as the **Log File / Folder Path** box.

??? question "The server closes soon after starting with `NoLoginTicket`"
    Epic's online service refused this computer. Open `platform.cfg` next to the server program and change `crossplatform=EOS` to `crossplatform=`. Epic and console players cannot join while it is off, and a game update may undo the change.

More help: [Troubleshooting](../troubleshooting.md).
