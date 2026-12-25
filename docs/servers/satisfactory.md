# Satisfactory

This page takes you from nothing to a running Satisfactory server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, player count and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Satisfactory**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `1690800`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Satisfactory**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`Engine\Binaries\Win64\FactoryServer-Win64-Shipping-Cmd.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Nothing to edit first. You set the server name and password from inside the game.
2. After the first start, open Satisfactory, go to **Server Manager**, add your server (use `127.0.0.1` if you play on the same computer), claim it and set an admin password.
3. Then in RSM, click the gear next to the server, choose **Edit Launch Settings**, and enter that password so RSM can read the player count.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Satisfactory](../assets/images/app/add-satisfactory.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| API Port | `7777` |
| Admin/Client Password | Leave empty the first time |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console fills with log lines and then settles down. The game's Server Manager shows the server as online.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| API | 7777 | TCP | Yes |
| Reliable messaging | 8888 | TCP | Yes |

## Using your server

### Commands

No typed commands. Manage the server from the game's Server Manager.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Friends see the server but time out"
    Port `8888` (TCP) is missing from your router or firewall.

??? question "Do not choose `FactoryServer.exe`"
    It is only a launcher and cannot be shut down safely.

More help: [Troubleshooting](../troubleshooting.md).
