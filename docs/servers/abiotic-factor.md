![Abiotic Factor logo](../assets/images/games/abioticLogo.png){ width="96" }

# Abiotic Factor

This page takes you from nothing to a running Abiotic Factor server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, console and safe shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Abiotic Factor**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 6) |

4. Click **Create server**.

![The setup form for Abiotic Factor](../assets/images/app/quick-abiotic-factor.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

A folder you already had keeps its world.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `AbioticFactor\Binaries\Win64\AbioticFactorServer-Win64-Shipping.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | UDP | Yes |
| Query port | 27015 | UDP | Yes |

## Using your server

### Commands

The game has no server commands. Manage players inside the game: press **Esc**, open **Player Management**, then the **Admin** tab. RSM cannot show a player count.

### Shutting down

Click **Shutdown**. RSM asks the server to close the same way pressing Ctrl+C would, so it can save. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "You cannot use admin tools"
    Check the password in the game matches the one after `-AdminPassword=`.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Abiotic Factor and its artwork, logos and other assets belong to Deep Field Games and Playstack. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
