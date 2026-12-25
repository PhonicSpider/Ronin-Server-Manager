# Conan Exiles

This page takes you from nothing to a running Conan Exiles server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Conan Exiles**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `443030`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Conan Exiles**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`ConanSandbox\Binaries\Win64\ConanSandboxServer-Win64-Shipping.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Start the server once and shut it down, so it creates its settings files.
2. Turn on remote control (RCON). Open `Game.ini` (in `ConanSandbox\Saved\Config\WindowsServer`, or with **Edit Config** in RSM) and add:

    ```ini
    [RconPlugin]
    RconEnabled=1
    RconPassword=ChooseAPassword
    RconPort=25575
    ```

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Conan Exiles](../assets/images/app/add-conan-exiles.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `25575` |
| RCON Password | The `RconPassword` you chose. This is not the in-game admin password |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console fills with log lines and then settles down.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| Peer port | 7778 | UDP | Yes |
| Query port | 27015 | UDP | Yes |
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** button. In the command box, type commands in lower case, for example `broadcast hello` or `help`.

### Shutting down

Click **Shutdown**. RSM sends `shutdown`, which saves first. The program can stay open afterwards, so RSM closes it after 45 seconds. There is no separate save command: the game saves by itself. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Buttons do nothing or there is no player count"
    Check `RconEnabled=1` is in `Game.ini`, the password matches, and you restarted the server after adding it.

More help: [Troubleshooting](../troubleshooting.md).
