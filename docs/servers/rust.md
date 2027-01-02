![Rust logo](../assets/images/games/rustLogo.png){ width="96" }

# Rust

This page takes you from nothing to a running Rust server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: start, commands, player count, save and shutdown.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Rust**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players see |
    | Max players | How many can join at once |

4. Click **Create server**.

![The setup form for Rust](../assets/images/app/quick-rust.png){ width="420" }

RSM downloads the server (free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start builds the map and takes several minutes. That screen tells you exactly what your friends type to join.

!!! tip "Already have the server files?"
    Choose **Add Existing Files** instead, pick the server folder and click **Next**. The same short form appears, filled in from your files where possible.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. You do not need it to get playing. The program RSM runs for this game is `RustDedicated.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 28015 | UDP | Yes |
| Query port | 28017 | UDP | Yes |
| WebRCON | 28016 | Only used on this computer | **No**, keep it closed |

## Using your server

### Admin password

RSM makes the admin password for you and uses it for its own buttons. It is shown on your server's screen with a **Copy** button. Do not share it.

### Commands

**List Players** and **Save** buttons. In the command box: `say hello`, `status`.

### Shutting down

Click **Shutdown**. RSM saves the world, then shuts the server down. Use **Force Kill** only if the server is frozen: it closes without saving.

## Plugins

!!! info "Needs Server Manager 1.12.48 or newer (beta)"

Open the server, then **Mods**.

1. Stop the server and select **Add Oxide**. Rust plugins need it. It is downloaded from [its GitHub page](https://github.com/OxideMod/Oxide.Rust/releases).
2. Download the plugins you want, then select **Add plugin file** and choose the `.cs` files. A running server loads them straight away.
3. **Remove** sends a plugin's file to the Recycle Bin.

- A plugin is a program that runs on your PC. Add only ones you trust.
- With Oxide your server shows as Modded in the server list players see.
- Server Manager puts Oxide back after it updates the server. If Steam looks after your copy of the server, its updates take Oxide out: select **Add Oxide** again.
- **Remove Oxide** updates the server to put the game's own files back. Your plugin files stay.

When a newer Oxide is out, the **Mods** tab shows an **Update** button (Server Manager 1.12.54 beta or newer). Stop the server first. Your plugins and settings stay.

## If something goes wrong

??? question "Buttons do nothing"
    Wait until the server has finished loading. If you changed the settings by hand, `+rcon.web 1` must stay in the arguments and the RCON password must match.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Rust and its artwork, logos and other assets belong to Facepunch Studios. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
