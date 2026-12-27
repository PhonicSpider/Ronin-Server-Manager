![tModLoader logo](../assets/images/games/tmodloaderLogo.png){ width="96" }

# tModLoader

This page takes you from nothing to a running tModLoader server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: download, setup, start, console commands and safe shutdown with a save. Joining from the game and running mods have not been tried.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **tModLoader**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | World name | The name of the new world |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 8) |
    | World size | Small, medium or large |

4. Click **Create server**.

![The setup form for tModLoader](../assets/images/app/quick-tmodloader.png){ width="420" }

RSM downloads tModLoader from its makers' own release page on GitHub (about 60 MB, no Steam account needed) and checks it arrived unaltered. It then writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. The first start takes about a minute longer, because tModLoader fetches the Microsoft .NET files it needs.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | TCP | Yes |

## Using your server

### Adding mods

1. In tModLoader on your own computer, turn on the mods you want.
2. Stop the server.
3. Copy the `.tmod` files and `enabled.json` into the server folder, under `tml-save\Mods`.
4. Start the server.

Everyone who joins needs the same mods.

### Commands

Type in the box under the Live Console, or use the buttons.

| Command | What it does |
| :--- | :--- |
| `playing` | Lists who is on |
| `modlist` | Lists the mods that are running |
| `say Hello` | Sends a message to everyone |
| `save` | Saves the world |

### Updating

The **Update** button on the **Upkeep** tab fetches the newest tModLoader. A backup is made first. Mods made for an older version may need updating too.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    tModLoader and its artwork belong to the tModLoader team. Terraria and its artwork belong to Re-Logic. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
