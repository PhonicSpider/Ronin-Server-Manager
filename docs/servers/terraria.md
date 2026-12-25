# Terraria

This page takes you from nothing to a running Terraria server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Not tested yet"
    Not tested on a real server yet. The server needs Microsoft XNA 4.0, which the test computer does not have.

## Step 1: Get the server files

A game server is a separate program from the game. It runs on your computer and your friends connect to it.

1. Download the **PC Dedicated Server** from the bottom of [terraria.org](https://terraria.org/) and unzip it into a new folder. If you own Terraria on Steam, the game folder already contains `TerrariaServer.exe`.
2. In RSM, click **+ Add New Server**, **Add Existing Files**, then **Terraria**.
3. Type a name, click **Browse** to choose the folder, then **Next**.

Use **Add Existing Files** for this game. It is not listed under **Install New Server**, because Steam will not send the Terraria server to a download that is not signed in.

The program RSM runs for this game is:

`TerrariaServer.exe`

RSM normally finds it by itself. If an **Executable Path** box appears, click **Browse** and pick that file.

## Step 2: Settings to change before the first start

1. Install [Microsoft XNA Framework 4.0](https://www.microsoft.com/en-us/download/details.aspx?id=27598) if the server will not start.
2. In the server folder, create a text file called `serverconfig.txt`, or run `TerrariaServer.exe` once by hand to create a world.

## Step 3: Check the Add screen

This screen appears after step 1. Most of it is filled in for you.

![The Add screen for Terraria](../assets/images/app/add-terraria.png){ width="420" }

*The pictured paths are examples. Yours will show your own folders.*

| Box | What to put in it |
| :--- | :--- |
| Configuration Files | The game's own settings. Empty tabs mean the game has not created the file yet |
| Launch Arguments | Start-up options. Change only what this page tells you to |
| Firewall Ports | Leave as they are |

The arguments worth knowing:

| Argument | Meaning |
| :--- | :--- |
| `-config serverconfig.txt` | Use your settings file |
| `-port 7777` | Game port |
| `-players 8` | Player limit |

Click **Add to RSM**. Your server now appears in the list on the left.

## Step 4: Start it

1. Click your server in the list on the left.
2. Click **Launch Server**.
3. The console says the server has started. If it asks a question instead, type the answer in the command box.

The dot next to the name turns green when the server is running. The **Live Console** panel shows what the server is saying.

## Step 5: Let friends join

Friends on the same home network can usually join once the Windows Firewall allows it. Friends elsewhere also need your router to forward the ports.

1. In RSM, run as Administrator, and on your server's screen click **Apply Rules** under **Firewall Ports**.
2. For friends outside your home, open your router's settings and forward the ports below to this computer. See [Letting friends connect](../getting-started.md#letting-friends-connect).

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | TCP | Yes |

## Using your server

### Commands

**List Players** and **Save World** buttons.

### Shutting down

Click **Shutdown**. RSM types `exit` into the server, which saves. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "It closes immediately with `FileNotFoundException`"
    XNA 4.0 is missing. Install it from the link in step 2.

More help: [Troubleshooting](../troubleshooting.md).
