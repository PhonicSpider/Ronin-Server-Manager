![Squad logo](../assets/images/games/squadLogo.png){ width="96" }

# Squad

This page takes you from nothing to a running Squad server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: download, setup, start, the player list, the password setting and safe shutdown. Joining from the game has not been tried.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Squad**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players search for |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 80) |

4. Click **Create server**.

![The setup form for Squad](../assets/images/app/quick-squad.png){ width="420" }

RSM downloads the server (about 15 GB, free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7787 | UDP | Yes |
| Query port | 27165 | UDP | Yes |
| Beacon port | 15000 | UDP | Yes |
| Admin console (RCON) | 21114 | TCP | No, keep it closed |

## Using your server

### Commands

Type in the box under the Live Console, or use the button. RSM sends them over the server's admin console and shows the player count.

| Command | What it does |
| :--- | :--- |
| `ListPlayers` | Lists who is on |
| `AdminBroadcast Hello` | Sends a message to everyone |

### Licensed servers

Offworld does not allow a join password on a [licensed server](https://joinsquad.com/server-licensing-and-administration-policies). Leave the box empty if you have a licence.

### Running two servers

RSM gives the second one its own ports. A full Squad server uses a lot of memory and processor, so check your PC can carry both.

## If something goes wrong

??? question "The player count stays at --"
    The password in `Rcon.cfg` has to match the one in the server's Launch Settings.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Squad and its artwork, logos and other assets belong to Offworld. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
