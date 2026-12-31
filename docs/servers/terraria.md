![Terraria logo](../assets/images/games/trLogo.png){ width="96" }

# Terraria

This page takes you from nothing to a running Terraria server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Not tested yet"
    Not tested on a real server yet. The server needs Microsoft XNA 4.0, which the test computer does not have.

## Set it up

1. Download the **PC Dedicated Server** from the bottom of [terraria.org](https://terraria.org/) and unzip it into a new folder. If you own Terraria on Steam, the game folder already contains `TerrariaServer.exe`.
2. If the server will not start, install [Microsoft XNA Framework 4.0](https://www.microsoft.com/en-us/download/details.aspx?id=27598).
3. In RSM, click **+ Add New Server**, **Add Existing Files**, then **Terraria**. It is not listed under **Install New Server**, because Steam will not send it to a download that is not signed in.
4. Type a name, click **Browse** to choose the folder that holds `TerrariaServer.exe`, then **Next**.
5. Fill in the short form.

    | Box | What it is |
    | :--- | :--- |
    | World | A new world, or one of the worlds you already have in `Documents\My Games\Terraria\Worlds`. If you have any, you must choose |
    | World name | The name of a new world |
    | Join password | What friends type to join. Leave it empty for no password |
    | Max players | How many can play at once (starts at 8) |
    | World size | Small, medium or large, for a new world |

Then click **Create server**.

![The setup form for Terraria](../assets/images/app/quick-terraria.png){ width="420" }

RSM writes `serverconfig.txt`. A new world is made in a `Worlds` folder inside the server folder. If the file already names a world, that world stays. A world you pick from Documents is played where it is, not copied.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. The program RSM runs for this game is `TerrariaServer.exe`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 7777 | TCP | Yes |

## Using your server

### Commands

**List Players** and **Save World** buttons.

### Shutting down

Click **Shutdown**. RSM types `exit` into the server, which saves. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "It closes immediately with `FileNotFoundException`"
    XNA 4.0 is missing. Install it from the link under **Set it up**.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Terraria and its artwork, logos and other assets belong to Re-Logic. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
