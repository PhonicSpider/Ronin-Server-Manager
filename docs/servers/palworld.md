![Palworld logo](../assets/images/games/palworldLogo.png){ width="96" }

# Palworld

This page takes you from nothing to a running Palworld server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, player count and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Palworld**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for none |
    | Max players | Up to 32 |

4. Click **Create server**.

![The setup form for Palworld](../assets/images/app/quick-palworld.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in under a minute. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `PalServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 8211 | UDP | Yes |
| Query port | 27015 | UDP | Yes |
| REST API | 8212 | Only used on this computer | **No**, keep it closed |

## Using your server

### Admin password

RSM makes the admin password for you and uses it for its own buttons. It is shown on your server's screen with a **Copy** button. Do not share it.

### Commands

!!! info "Needs Server Manager 1.12 or newer (beta)"

There are buttons for **Server Info**, **List Players**, **Server Performance**, **Show Settings**, **Save World**, **Send Message** and **Kick Player**, and you can type these in the command box:

| Command | What it does |
| :--- | :--- |
| `info` | The server's name and version |
| `players` | Who is on, with each player's userid |
| `metrics` | How well the server is running |
| `settings` | The settings in use |
| `save` | Saves the world |
| `announce <message>` | Shows a message to everyone |
| `kick <userid> [reason]` | Removes a player |
| `ban <userid> [reason]` | Bans a player |
| `unban <userid>` | Lifts a ban |
| `shutdown <seconds> [message]` | Shuts down after a countdown |
| `stop` | Stops at once, without saving |

### Shutting down

Click **Shutdown**. RSM asks the server to save and shut down. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console is empty"
    Expected. Palworld does not write a log that RSM can show.

??? question "No player count"
    `RESTAPIEnabled` must be `True`, the password must match, and the server must have been restarted.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Palworld and its artwork, logos and other assets belong to Pocketpair. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
