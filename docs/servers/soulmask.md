![Soulmask logo](../assets/images/games/soulmaskLogo.png){ width="96" }

# Soulmask

This page takes you from nothing to a running Soulmask server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count, save and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Soulmask**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 20) |

4. Click **Create server**.

![The setup form for Soulmask](../assets/images/app/quick-soulmask.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `WS\Binaries\Win64\WSServer-Win64-Shipping.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 8777 | UDP | Yes |
| Query port | 27015 | UDP | Yes |
| RCON | 19000 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** and **Save World** buttons. Saving takes about 10 seconds.

### Shutting down

Click **Shutdown**. RSM sends `SaveAndExit 5`. The server saves and closes in about a minute. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "No player count"
    Check that the **RCON Password** box is not empty, and all three `-rcon` settings must still be in the arguments.

??? question "The first start seems stuck"
    On the test computer one first start stopped partway and never became ready. Click **Shutdown**, then **Launch Server** again. The second start worked.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Soulmask and its artwork, logos and other assets belong to CampFire Studio and Qooland Games. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
