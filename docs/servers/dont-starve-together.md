![Dont Starve Together logo](../assets/images/games/dstLogo.png){ width="96" }

# Don't Starve Together

![Don't Starve Together](../assets/images/banners/dont-starve-together.jpg)

<small>Image from Klei's press kit.</small>

This page takes you from nothing to a running Don't Starve Together server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: setup, start, saving from RSM and safe shutdown. Running it online with a Klei token was not tested.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Don't Starve Together**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for none |
    | Max players | 1 to 64 |
    | Game mode | Survival, Endless or Wilderness |
    | Klei server token | Only for friends outside your home. **Get a token** opens your Klei account page |

4. Click **Create server**.

RSM downloads the server (free, no sign-in needed, about 4.5 GB), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in about a minute.

Without a token the server is for your home network only. RSM makes one world, without caves.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `dontstarve_dedicated_server_nullrenderer_x64.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 10999 | UDP | Yes, with a token |
| Steam ports | 27018 and 8768 | UDP | Yes, with a token |

## Using your server

### Commands

**Save World** saves now. You can also type commands, for example `c_announce("Dinner")`. RSM does not show a player count for this game.

### Shutting down

Click **Shutdown**. RSM tells the server `c_shutdown(true)`, which saves first. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "Friends outside your home cannot see it"
    Get a Klei token and put it in `saves\\Cluster_1\\cluster_token.txt`, then set `offline_cluster` and `lan_only_cluster` to `false` in `cluster.ini`.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Don't Starve Together and its artwork, logos and other assets belong to Klei Entertainment. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
