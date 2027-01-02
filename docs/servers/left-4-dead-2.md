![Left 4 Dead 2 logo](../assets/images/games/l4d2Logo.png){ width="96" }

# Left 4 Dead 2

This page takes you from nothing to a running Left 4 Dead 2 server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: setup, start, status, changing map and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Left 4 Dead 2**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for none |
    | Map | The campaign to start on |

4. Click **Create server**.

RSM downloads the server (free, no sign-in needed, about 10 GB), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up, usually in under a minute.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `srcds.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27015 | UDP | Yes |

## Using your server

### Commands

Type any server command in the box, for example `status` or `changelevel c2m1_highway`. **List Players** runs `status`. The admin password RSM made is shown on the server card.

### Shutting down

Click **Shutdown**. RSM sends `quit`. Use **Force Kill** only if the server is frozen: it closes without saving.

## Plugins

!!! info "Needs Server Manager 1.12.51 or newer (beta)"

Open the server, then **Mods**.

1. Stop the server and select **Add SourceMod**. It is downloaded with Metamod:Source, which it runs on, from their GitHub pages.
2. Download the plugins you want, then select **Add plugin file** and choose the `.smx` files.
3. **Remove** sends a plugin to the Recycle Bin.

- A plugin is a program that runs on your PC. Add only ones you trust.
- **Remove SourceMod** keeps your plugins and settings.
- SourceMod's own plugins are not listed. A new plugin loads at the next map change.

When a newer SourceMod is out, the **Mods** tab shows an **Update** button (Server Manager 1.12.54 beta or newer). Stop the server first. Your plugins and settings stay.

## If something goes wrong

??? question "Commands are not answered"
    Keep `-usercon` and `-ip 0.0.0.0` in the arguments, and the RCON password in `left4dead2\\cfg\\server.cfg`.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Left 4 Dead 2 and its artwork, logos and other assets belong to Valve. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
