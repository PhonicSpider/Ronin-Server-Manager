![Icarus logo](../assets/images/games/icarusLogo.png){ width="96" }

# Icarus

This page takes you from nothing to a running Icarus server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: download, setup, start and safe shutdown. Joining from the game, and the join password, have not been tried.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Icarus**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players search for |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (1 to 8) |

4. Click **Create server**.

![The setup form for Icarus](../assets/images/app/quick-icarus.png){ width="420" }

RSM downloads the server (about 10 GB, free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. 

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 17777 | UDP | Yes |
| Query port | 27015 | UDP | Yes |

## Using your server

### Admin commands

Icarus has no server console. Type admin commands in the game's own chat, starting with `/AdminLogin` and the admin password shown on your server's card in RSM.

### Where your progress is

Everything is kept in the `data` folder inside the server folder, so it is part of your RSM backups. The first player on the server picks or starts a prospect (a mission). The server opens the last one again the next time it starts.

### An empty server stays up

Icarus normally closes itself after five minutes with nobody on it. RSM turns that off.

## If something goes wrong

??? question "You already had an Icarus server"
    It most likely saves under `%localappdata%\Icarus`, shared by every server on the PC. RSM does not move saves. Add it with **Add Existing Files** and use the full settings screen.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Icarus and its artwork, logos and other assets belong to RocketWerkz. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
