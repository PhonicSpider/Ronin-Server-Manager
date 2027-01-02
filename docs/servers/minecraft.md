![Minecraft logo](../assets/images/games/mcLogo.png){ width="96" }

# Minecraft (Java Edition)

This page takes you from nothing to a running Minecraft server. You do not need to have used Ronin Server Manager (RSM) before. If you have not installed it yet, do [Getting Started](../getting-started.md) first.

!!! warning "Partly tested"
    Partly tested: setting up, starting, commands and shutdown were checked on a real server. The player count and joining with a player have not been.

## Set up a new server

Needs Server Manager 1.12.57 or newer.

1. Install Java (see below), free from [adoptium.net](https://adoptium.net/).
2. Click **+ Add New Server**, **Install New Server**, then **Minecraft**.
3. Choose what the server runs:

    ![Choosing what a Minecraft server runs](../assets/images/app/minecraft-setup.png){ width="420" }

    | Choice | What you get |
    | :--- | :--- |
    | Plain Minecraft | No mods. Friends join with normal Minecraft |
    | My own choice of mods | An empty Fabric or NeoForge server. Add mods on its **Mods** tab |
    | A modpack | Search Modrinth, or choose a `.mrpack` or server file from this computer. For a CurseForge pack, download its server file from CurseForge first |

4. The next screen says what it runs, how big the download is and whether the right Java is installed. Type a name, choose how much memory to give it, read and tick the Minecraft licence, then **Download and create server**.

Which Java you need depends on the Minecraft version: 1.20.5 to 1.21 need Java 21, 26 and newer need Java 25. The screen tells you if yours is too old. Some older modpacks do not work with a Java much newer than they were made for.

NeoForge is set up by running its own installer with your Java, which takes a few minutes.

## Mods

Open a Fabric or NeoForge server, then **Mods**. Stop the server before changing anything.

![The Mods tab of a Minecraft server](../assets/images/app/mods-minecraft.png)

- **+ Add mods** searches Modrinth for mods that work with your server's loader and version. If a mod needs others, Server Manager names them and asks before adding them all.
- **Check for updates** shows which mods have a newer version, with an **Update** button.
- **Remove** takes a mod out. A copy is kept in the server folder under `rsm-mods-backup`. A world that used the mod may lose what the mod added.
- A file you put in the `mods` folder yourself is listed as yours and is never changed or removed.
- Mods marked **Friends need it too** must also be installed in your friends' Minecraft. **Copy the list for them** copies their names.

Mods are programs that run on your computer. Add only ones you trust.

## Use a server you already have

1. Install Java (version 21 or newer suits current Minecraft), free from [adoptium.net](https://adoptium.net/).
2. Make a new folder, for example `C:\Servers\Minecraft`.
3. Download `server.jar` from the [official Minecraft page](https://www.minecraft.net/en-us/download/server) into that folder.
4. In RSM, click **+ Add New Server**, **Add Existing Files**, then **Minecraft**.
5. Type a name, click **Browse** to choose the folder, then **Next**.
6. Fill in the short form.

    | Box | What it is |
    | :--- | :--- |
    | Server message | The line shown under your server in the game's list |
    | Max players | How many can play at once (starts at 20) |
    | Memory for the server | Automatic gives 2 to 4 GB. Large modpacks need more |
    | I accept the Minecraft licence | Minecraft will not run a server until you agree to its [licence (EULA)](https://aka.ms/MinecraftEULA). Read it, then tick the box yourself |

Then click **Create server**.

![The setup form for Minecraft](../assets/images/app/quick-minecraft.png){ width="420" }

RSM finds Java, writes the settings and your licence answer, picks free ports, opens Windows Firewall (when RSM runs as Administrator) and starts the server. A folder with mods (Fabric, Quilt or an older Forge) is started through its own loader file. If RSM cannot tell which file that is, it says so: use **More settings** and choose it. Minecraft has no join password: to limit who can join, type `whitelist on` and `whitelist add PlayerName` in the console.

??? note "More settings"
    The **More settings** button on that form shows every start-up argument and port before the server is added. The program RSM runs for this game is `java.exe (from Java) and server.jar`.

## Start and stop it

Click your server in the list on the left. **Launch Server** starts it and **Shutdown** stops it. The dot next to the name is green while it runs, and the **Live Console** shows what it is saying.

## If friends outside your home cannot join

Friends on your home network only need the Windows Firewall to be open. If the Ready to play screen says it was not, close RSM, right-click it, choose **Run as administrator**, open your server and click **Apply Rules** under **Firewall Ports**.

Friends elsewhere also need your router to forward the game ports to this computer. The Ready to play screen lists the numbers for your server. See [Letting friends connect](../getting-started.md#letting-friends-connect).

These are the usual ports. A second server gets different ones:

| Port | Number | Type | Forward on router? |
| :--- | :--- | :--- | :--- |
| Game port | 25565 | TCP | Yes |
| RCON | 25575 | Only used on this computer | **No**, keep it closed |

## Using your server

### Commands

**List Players**, **Save World**, **Set Day** and **Clear Weather** buttons. You can type any server command in the command box, for example `say hello` or `op YourName`.

### Shutting down

Click **Shutdown**. RSM types `stop` into the server, so the world is saved. Use **Force Kill** only if the server is frozen: it closes without saving.

## If something goes wrong

??? question "The server starts and stops at once"
    Your Java is too old for this Minecraft version, or the licence box was not ticked.

??? question "It says it cannot access the jar file"
    The name after `-jar` must match the file in the folder exactly.

??? question "The server is very slow or runs out of memory"
    Raise the number in `-Xmx` and `-Xms`, but leave at least 2 GB for Windows.

More help: [Troubleshooting](../troubleshooting.md).

---

!!! info "Game artwork and trademarks"
    Minecraft and its artwork, logos and other assets belong to Mojang Studios and Microsoft. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.

    NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.
