# ARK: Survival Ascended

This page takes you from nothing to a running ARK: Survival Ascended server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, commands, player count, save and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **ARK: Survival Ascended**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `2430930`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **ARK: Survival Ascended**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`ShooterGame\Binaries\Win64\ArkAscendedServer.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Choose an admin password. Type it in **two places** on the Add screen: straight after `ServerAdminPassword=` in the **Launch Arguments** box, and in the **Admin Password** box.
2. The settings files (`GameUserSettings.ini` and `Game.ini`) are empty until the server has been started and shut down once. That is normal.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for ARK: Survival Ascended](../assets/images/app/add-ark-survival-ascended.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `27020` |
| Admin Password | The same password you put in the arguments |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. Wait for the console to say the server is **advertising for join**. It took about 2 minutes in testing. Commands do not answer before that.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

!!! warning
    The console shows the start command, which includes your admin password. Do not post screenshots of it.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| Peer port | 7778 | UDP | Yes |
| Query port | 27015 | UDP | Yes |
| RCON | 27020 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save World** buttons. In the command box you can type `ServerChat hello` or `DestroyWildDinos`.

### Shutting down

Click **Shutdown**. RSM saves the world, then shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Buttons do nothing"
    The admin password in the **Launch Arguments** box and in the password box must be exactly the same, and commands only work once the server has finished loading.

??? question "The console stays empty"
    Keep `-forcelogflush` in the arguments, and point the log box at the file `ShooterGame.log`, not at the folder.

More help: [Troubleshooting](../troubleshooting.md).
