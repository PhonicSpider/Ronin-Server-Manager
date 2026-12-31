![Arma Reforger logo](../assets/images/games/reforgerLogo.png){ width="96" }

# Arma Reforger

This page takes you from nothing to a running Arma Reforger server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! success "Tested"
    Tested on a real server: download, setup, start and safe shutdown with a save. Joining from the game, the join password and mods have not been tried.

## Set it up

1. Click **+ Add New Server** at the bottom left.
2. Choose **Install New Server**, then click **Arma Reforger**.
3. Fill in the few boxes below, or leave them as they are.

    | Box | What it is |
    | :--- | :--- |
    | Server name | The name players search for |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (1 to 128, starts at 32) |
    | Scenario | Which map and game mode to run |

4. Click **Create server**.

![The setup form for Arma Reforger](../assets/images/app/quick-arma-reforger.png){ width="420" }

RSM downloads the server (about 12 GB, free, no sign-in needed), writes its settings, picks ports that nothing else on your computer is using, opens Windows Firewall (when RSM runs as Administrator) and starts it. **Ready to play** appears when the server is up. 

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 2001 | UDP | Yes |
| Query port | 17777 | UDP | Yes |

## Using your server

### Admin

There are no RSM buttons for this game. In the game chat, type `#login` followed by the admin password shown on your server's card in RSM.

### Settings and mods

All settings are in `server.json` in the server folder. RSM keeps anything you add there, such as a `mods` list, when you go through setup again.

### Player count

RSM cannot show a player count for this game.

## If something goes wrong

??? question "The server closes straight after starting"
    A mistake in `server.json`, such as a stray comma, stops it. The console names the problem. RSM keeps a copy of the old file (ending in `.bak-` and a date) whenever it changes it.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Arma Reforger and its artwork, logos and other assets belong to Bohemia Interactive. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
