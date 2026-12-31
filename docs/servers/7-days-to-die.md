![7 Days to Die logo](../assets/images/games/sevenDaysLogo.png){ width="96" }

# 7 Days to Die

![7 Days to Die](../assets/images/banners/7-days-to-die.jpg)

<small>Image from The Fun Pimps's press kit.</small>

This page takes you from nothing to a running 7 Days to Die server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server, with crossplay turned off (see "If something goes wrong").

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **7 Days to Die**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 8) |
    | World | A made-by-hand map or one of the ready-made ones |

4. Click **Create server**.

![The setup form for 7 Days to Die](../assets/images/app/quick-7-days-to-die.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

A new server keeps its saves in a `UserData` folder inside the server folder, with crossplay turned off. An existing server keeps both as they were.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `7DaysToDieServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 26900 | TCP and UDP | Yes |
| Extra game ports | 26901 to 26903 | UDP | Yes |
| Telnet | 8081 | Only used on this computer | **No**, keep it closed |
| Control panel | 8080 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save** buttons. In the command box you can also type `say "hello"`, `gettime` or `help`.

### Shutting down

Click **Shutdown**. RSM saves the world and shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The console stays empty"
    The Arguments box must contain `-logfile` followed by the same file as the **Log File / Folder Path** box.

??? question "The server closes soon after starting with `NoLoginTicket`"
    Epic's online service turned this server away, and the console says so (1.12.37 or newer). It is often temporary: wait a while and try again. If it keeps happening, open `platform.cfg` next to the server program and change `crossplatform=EOS` to `crossplatform=`. Epic and console players cannot join while it is off, and a game update may undo the change.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    7 Days to Die and its artwork, logos and other assets belong to The Fun Pimps. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
