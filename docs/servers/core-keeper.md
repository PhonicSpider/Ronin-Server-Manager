![Core Keeper logo](../assets/images/games/coreKeeperLogo.png){ width="96" }

# Core Keeper

![Core Keeper](../assets/images/banners/core-keeper.jpg)

<small>Image from Fireshine Games's press kit.</small>

This page takes you from nothing to a running Core Keeper server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: setup, start, console and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Core Keeper**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | World name | The name players see |
    | Join password | For joining by address. RSM makes one up for you |
    | Max players | 1 to 100. The game is tuned for 8 |
    | World type | Only used when the world is first made |

4. Click **Create server**.

RSM downloads the server (free, no sign-in needed, about 500 MB), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in under a minute.

!!! tip "Already have a server?"
    **Add Existing Files** shows the full settings screen, because an older server keeps its world elsewhere in Windows.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `CoreKeeperServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27100 | UDP | Yes, only for joining by address |

## Using your server

### Commands

The game has no server commands, so RSM cannot show a player count.

### Shutting down

Click **Shutdown**. RSM asks the server to close, the same way its own start script does. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Joining by address does not work"
    Friends can use the Game ID shown in the console instead. It needs no router changes.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Core Keeper and its artwork, logos and other assets belong to Pugstorm and Fireshine Games. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
