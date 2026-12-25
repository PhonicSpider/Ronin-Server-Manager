# Valheim

This page takes you from nothing to a running Valheim server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console and safe shutdown.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

=== "Let RSM download it (easiest)"

    1. Click **+ Add New Server** at the bottom left.
    2. Choose **Install New Server**.
    3. Click **Valheim**.
    4. Type a name for your server, then click **Begin Install**.
    5. Wait for the progress bar to finish. The next screen is the one in step 3.

    RSM uses SteamCMD, Valve's free download tool (Steam app `896660`). You do not need to own the game or sign in.

=== "I already have the files"

    1. Click **+ Add New Server**, then **Add Existing Files**.
    2. Click **Valheim**.
    3. Type a name, click **Browse** to choose the server folder, then **Next**.

The program RSM runs for this game is:

`valheim_server.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. This game has no settings file. In the **Launch Arguments** box, change the name after `-name`, the world after `-world`, and the password after `-password`.
2. The password must be at least 5 characters and must not be part of the server name.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Valheim](../assets/images/app/add-valheim.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-name "..."` | The name players see |
| `-world "..."` | Your world |
| `-password "..."` | What players type to join |
| `-public 1` | Show in the server list. Use `0` to hide it |
| `-port 2456` | Game port |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console says `Game server connected`.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game ports | 2456 to 2458 | UDP | Yes |

## Using your server

### Commands

The game has no server commands, so RSM cannot show a player count. Admin commands are used from inside the game.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would, which saves the world. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console is empty"
    Keep `-logFile` (capital F) in the arguments.

More help: [Troubleshooting](../troubleshooting.md).
