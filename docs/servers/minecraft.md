# Minecraft (Java Edition)

This page takes you from nothing to a running Minecraft (Java Edition) server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Partly tested"
    Partly tested: the first start was checked. Commands, player count and shutdown have not been tested on a real server yet.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

1. Install Java (version 21 suits current Minecraft).
2. Make a new folder, for example `C:\Servers\Minecraft`.
3. Download `server.jar` from the [official Minecraft page](https://www.minecraft.net/en-us/download/server) into that folder.
4. In RSM, click **+ Add New Server**, **Add Existing Files**, then **Minecraft**.
5. Type a name, click **Browse** to choose the folder, then **Next**.

The program RSM runs for this game is:

`java.exe (from Java) and server.jar`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Read the [Minecraft EULA](https://aka.ms/MinecraftEULA). Start the server once; it closes and creates `eula.txt`. If you agree to the EULA, open `eula.txt` and change `eula=false` to `eula=true`.
2. To change the world name or player limit, click **Edit Config** and edit `server.properties`.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Minecraft (Java Edition)](../assets/images/app/add-minecraft.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| Executable Path | The `java.exe` from your Java install, for example `C:\Program Files\Java\jdk-21\bin\java.exe`. Not the `.jar` file |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-Xmx4G` | The most memory the server may use (4 GB here) |
| `-Xms4G` | Memory reserved at start |
| `-jar server.jar` | The server file. Change the name if yours differs |
| `nogui` | Keep this. Without it the console stays empty |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console says `Done` followed by a time.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 25565 | TCP | Yes |
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players**, **Save World**, **Set Day** and **Clear Weather** buttons. You can type any server command in the command box, for example `say hello` or `op YourName`.

### Shutting down

Click **Shutdown**. RSM types `stop` into the server, so the world is saved. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The server starts and stops at once"
    `eula.txt` still says `eula=false`, or your Java is too old for this Minecraft version.

??? question "It says it cannot access the jar file"
    The name after `-jar` must match the file in the folder exactly.

??? question "The server is very slow or runs out of memory"
    Raise the number in `-Xmx` and `-Xms`, but leave at least 2 GB for Windows.

More help: [Troubleshooting](../troubleshooting.md).
