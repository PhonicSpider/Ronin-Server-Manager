![Unturned logo](../assets/images/games/unturnedLogo.png){ width="96" }

# Unturned

![Unturned](../assets/images/banners/unturned.jpg)

<small>Image from Smartly Dressed Games' press kit.</small>

This page takes you from nothing to a running Unturned server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: setup, start, console and safe shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Unturned**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for none |
    | Max players | 2 to 48 |
    | Map | The map to play |

4. Click **Create server**.

RSM downloads the server (free, no sign-in needed, about 2 GB), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in under a minute.

!!! tip "Already have a server?"
    **Add Existing Files** shows the full settings screen, so your current server is left as it is.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `Unturned.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game ports | 27015 and 27016 | UDP | Yes |

## Using your server

### Commands

Unturned does not accept commands from another program, so RSM cannot send any or show a player count. Make yourself an admin inside the game.

### Shutting down

Click **Shutdown**. RSM sends the same signal as Ctrl+C, and the server saves before it closes. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Friends cannot find it in the server list"
    Listing needs a free Steam login token, which RSM does not set up yet. Friends can join by address, or with the server code shown in the console.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Unturned and its artwork, logos and other assets belong to Smartly Dressed Games. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
