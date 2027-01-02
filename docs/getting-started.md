# Getting Started

Ronin Server Manager (RSM) is a Windows program that runs game servers for you. It downloads the server, starts and stops it, shows what it is doing, and lets you change its settings. You do not need to know how to use a command prompt.

You will need a Windows 10 or 11 computer that can stay on while people play, a few to many gigabytes of free disk space (it depends on the game), and an internet connection.

## 1. Install RSM

1. Go to the [Releases page](https://github.com/PhonicSpider/Ronin-Server-Manager/releases) and download the newest `.exe` installer.
2. Run it. If Windows says it protected your PC, click **More info**, then **Run anyway**. This appears because the installer is not code-signed.
3. RSM opens when the install finishes.

!!! tip "Run as Administrator"
    Right-click the RSM shortcut and choose **Run as administrator**. It is needed to open firewall ports, and for some games such as Space Engineers. A green **ADMIN** badge at the top left shows it worked.

!!! info "Parts marked Needs 1.12"
    A part of these guides marked this way needs Server Manager 1.12 or newer. Update from 1.11 to get it.

## 2. Look around

![The RSM home screen](assets/images/app/home.png)

| Where | What it is |
| :--- | :--- |
| **Network Home** | How busy your computer is, your servers' last backups, a **PC health** check and a log of what RSM has done |
| **Firewall Manager** | The network ports RSM has opened |
| **Servers** (left list) | Every server you have added. It is empty at first |
| **+ Add New Server** | Where you begin |
| **Start All / Stop All** | Start or stop every server |
| **App Settings** | Look of the app, backing up everything, [connecting to the web portal](portal.md), and whether RSM starts with Windows |
| **Help & Docs** | Opens this website |
| **What's New** | What changed in the latest versions |
| **Minimize to Tray** | Hides the window and leaves your servers running |

## 3. Add your first server

Click **+ Add New Server**. You have two choices.

![Install a new server or add files you already have](assets/images/app/add-choice.png){ width="420" }

- **Install New Server**: you do not have the server yet. RSM downloads it.
- **Add Existing Files**: you already have a server folder.

!!! success "Servers set themselves up"
    There are no start-up commands or settings files to edit. Answer a few questions, click **Create server**, and wait for **Ready to play**. **Your game's page shows each step**: see [Server guides](servers/index.md).

=== "Install New Server"

    Pick the game, fill in the short form (the server's name, a password if you want one, and a few others) and click **Create server**. Big games can take a long time to download.

=== "Add Existing Files"

    Pick the game, type a name, **Browse** to the server folder and click **Next**.

    ![Pointing RSM at an existing server](assets/images/app/existing-folder.png){ width="420" }

    Most games then show the same short form, filled in from your files. Space Engineers, Project Zomboid, Sons of the Forest and Satisfactory keep an existing server's saves somewhere else, so for those a review screen with every setting follows. Their pages explain it.

## 4. Run it

Click the server in the left list.

![The screen for one server](assets/images/app/manager.png)

| Button or panel | What it does |
| :--- | :--- |
| **Launch Server** | Starts the server |
| **Shutdown** | Stops it properly, saving first where the game allows |
| **More** | **Open Folder**, and **Force Kill**, which ends a frozen server at once and loses unsaved progress |
| **Server** tab | The live console with a box for commands, who is on, and quick action buttons |
| **History** tab | [Players, load, crashes and disk space over 30 days](history.md) |
| **Upkeep** tab | [Backups, game updates, restarts and schedules](upkeep.md) |
| **Mods** tab | Plugins or mods, for games that take them |
| **Settings** tab | Launch settings, **Auto-Restart** (starts the server again if it crashes), **Edit Config** for the game's settings files, ports with **Apply rules** for Windows Firewall, and delete |

![The Settings tab](assets/images/app/settings.png)

Deleting a server removes it from Server Manager's list; you are asked first, and can keep or delete its files.

In Launch settings, the port and password are what RSM uses to send commands, so they have to match the game's own settings. A warning appears there when a port does not match, or when another server uses the same one. Program files and start-up options are under **Advanced**.

## Letting friends connect

Two doors are usually in the way.

1. **Windows Firewall** on your computer. On the server's **Settings** tab, click **Apply rules** (RSM must be running as Administrator).
2. **Your router**, only for friends outside your home. Only you, the host, do this. Your friends change nothing on their routers. Sign in to the router (the address and password are often on a sticker on it), find **Port forwarding**, and forward the ports listed on your game's page to your computer's local address. Router menus differ, so your router's manual is the best guide.

Friends on your home network connect to your computer's local address. Friends elsewhere use your public address, which you can find by searching "what is my IP". Share it only with people you trust.

!!! danger "Never forward the command ports"
    Ports marked RCON, Telnet or API let someone control your server. RSM uses them on your own computer only.

## Running several servers

You can run as many servers as your computer can handle, of the same game or different games. Each one needs **its own folder** and **its own ports**. Servers set up with the short form get both automatically. If you add one with the full settings screen, check that no two servers share a port number, including the RCON or API port.

If you close or restart RSM while servers are running, it finds them again and matches each one to its own entry. If it cannot be sure which program is which, it says so in the log on **Network Home** and leaves them unlinked instead of guessing.

## Changing settings

Click **Edit Config**, change what you need, and press **Save Changes** (or Ctrl+S). RSM saves a backup copy of the old file first. Restart the server for changes to take effect.

![The settings editor](assets/images/server-dets/configEdit.png)

Those settings-file copies go to `Desktop\RSM-Files\Backups`. You can change that in **App Settings**. To back up your **world**, see [Backups, updates and schedules](upkeep.md).

## Next

Open the page for your game in [Server guides](servers/index.md). If something is not working, see [Troubleshooting](troubleshooting.md).
