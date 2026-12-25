# ARK: Survival Evolved

This page takes you from nothing to a running ARK: Survival Evolved server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console, commands, player count, save and shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **ARK: Survival Evolved**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `376030`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **ARK: Survival Evolved**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`ShooterGame\Binaries\Win64\ShooterGameServer.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Choose an admin password. Type it in **two places** on the Add screen: straight after `ServerAdminPassword=` in the **Launch Arguments** box, and in the **RCON Password** box.
2. To name your server, add `?SessionName=MyServer` straight after `TheIsland?listen` (no spaces).

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for ARK: Survival Evolved](../assets/images/app/add-ark.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| RCON Port | `27020` |
| RCON Password | The same password you put in the arguments |
| Firewall Ports | Leave as they are |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The first start builds the world and can take several minutes, longer on a mechanical hard drive. Commands work once the console says the server has started.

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
| RCON | 27020 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players**, **Save World** and **Destroy Wild Dinos** buttons.

### Shutting down

Click **Shutdown**. RSM saves the world, then shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Buttons do nothing"
    The admin password in the **Launch Arguments** box and in the password box must be exactly the same, and commands only work once the server has finished loading.

??? question "The console stays empty"
    Keep `-forcelogflush` in the arguments, and point the log box at the file `ShooterGame.log`, not at the folder.

More help: [Troubleshooting](../troubleshooting.md).
