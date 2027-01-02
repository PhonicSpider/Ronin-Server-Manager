![Counter-Strike 2 logo](../assets/images/games/cs2Logo.png){ width="96" }

# Counter-Strike 2

This page takes you from nothing to a running Counter-Strike 2 server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, map change, player count and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Counter-Strike 2**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 10) |
    | Map | The first map |
    | Steam server token | Only needed for friends outside your home. The **Get a token** button opens the free Steam page where you make one |

4. Click **Create server**.

![The setup form for Counter-Strike 2](../assets/images/app/quick-counter-strike-2.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. It is a very big download (about 72 GB), so check your free disk space. **Ready to play** appears when the server is up. The first start can take several minutes. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `game\bin\win64\cs2.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 27015 | UDP | Yes |
| RCON | 27015 (TCP) | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players** button. In the command box: `say hello`, `changelevel de_inferno`, `status`.

### Shutting down

Click **Shutdown**. RSM sends `quit`. Use **Force Kill** only if the server is frozen: it closes without saving.

## Plugins

!!! info "Needs Server Manager 1.12.51 or newer (beta)"

Open the server, then **Mods**.

1. Stop the server and select **Add CounterStrikeSharp**. It is downloaded with Metamod:Source, which it runs on, from their GitHub pages.
2. Download the plugins you want, then select **Add plugin (zip)** and choose the `.zip` files.
3. **Remove** sends a plugin to the Recycle Bin.

- A plugin is a program that runs on your PC. Add only ones you trust.
- **Remove CounterStrikeSharp** keeps your plugins and settings.
- Windows also needs the [Microsoft Visual C++ Redistributable](https://aka.ms/vs/17/release/vc_redist.x64.exe).
- Server Manager switches Metamod on again after it updates the server. If Steam looks after your copy, select **Add CounterStrikeSharp** again after an update.
- Valve can ban hosts whose plugins give players skins, ranks or items they do not own. See [Steam Support](https://help.steampowered.com/en/faqs/view/07AF-502E-A104-BD4B).
- A plugin that needs extra shared libraries has to be copied in by hand.

When a newer CounterStrikeSharp is out, the **Mods** tab shows an **Update** button (Server Manager 1.12.54 beta or newer). Stop the server first. Your plugins and settings stay.

## If something goes wrong

??? question "Commands fail or the player count is blank"
    The password in `server.cfg` and the **RCON Password** box must match. Keep `-usercon` and `0.0.0.0` in the arguments.

??? question "Friends cannot find the server"
    A public server needs a Steam token (the box on the setup form) and the router port opened.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Counter-Strike 2 and its artwork, logos and other assets belong to Valve. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
