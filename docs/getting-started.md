# Getting Started

Ronin Server Manager (RSM) is a Windows program that runs game servers for you. It downloads the server, starts and stops it, shows what it is doing, and lets you change its settings. You do not need to know how to use a command prompt.

You will need a Windows 10 or 11 computer that can stay on while people play, a few to many gigabytes of free disk space (it depends on the game), and an internet connection.

## 1. Install RSM

1. Go to the [Releases page](https://github.com/PhonicSpider/Ronin-Server-Manager/releases) and download the newest `.exe` installer.
2. Run it. If Windows says it protected your PC, click **More info**, then **Run anyway**. This appears because the installer is not code-signed.
3. RSM opens when the install finishes.

!!! tip "Run as Administrator"
    Right-click the RSM shortcut and choose **Run as administrator**. It is needed to open firewall ports, and for some games such as Space Engineers. A green **ADMIN** badge at the top left shows it worked.

## 2. Look around

![The RSM home screen](assets/images/app/home.png)

| Where | What it is |
| :--- | :--- |
| **Network Home** | How busy your computer is, and a log of what RSM has done |
| **Firewall Manager** | The network ports RSM has opened |
| **Servers** (left list) | Every server you have added. It is empty at first |
| **+ Add New Server** | Where you begin |
| **Start All / Stop All** | Start or stop every server |
| **App Settings** | Look of the app, where backups go, and whether RSM starts with Windows |
| **Help & Docs** | Opens this website |
| **Minimize to Tray** | Hides the window and leaves your servers running |

## 3. Add your first server

Click **+ Add New Server**. You have two choices.

![Install a new server or add files you already have](assets/images/app/add-choice.png){ width="420" }

- **Install New Server**: you do not have the server yet. RSM downloads it.
- **Add Existing Files**: you already have a server folder.

!!! success "Valheim, Rust and Palworld set themselves up"
    For these three there are no start-up commands or settings files to edit. Answer two or three questions, click **Create server**, and wait for **Ready to play**. Their guides show each step: [Valheim](servers/valheim.md), [Rust](servers/rust.md), [Palworld](servers/palworld.md).

For the other games, follow the steps below.

=== "Install New Server"

    Pick the game, give your server a name, check where it will be installed, and click **Begin Install**. Big games can take a long time.

    ![Naming a new server](assets/images/app/install-name.png){ width="420" }

=== "Add Existing Files"

    Pick the game, give your server a name, **Browse** to the server folder and click **Next**.

    ![Pointing RSM at an existing server](assets/images/app/existing-folder.png){ width="420" }

For these other games a review screen follows. **Your game's page explains exactly what to type there**: see [Server guides](servers/index.md). Finish with **Add to RSM**.

## 4. Run it

Click the server in the left list.

![The screen for one server](assets/images/app/manager.png)

| Button or panel | What it does |
| :--- | :--- |
| **Launch Server** | Starts the server |
| **Shutdown** | Stops it properly, saving first where the game allows |
| **Force Kill** | Ends a frozen server at once. Unsaved progress is lost |
| **Open Folder** | Opens the server's folder |
| **Edit Config** | Edits the game's settings files. Shown only for games that have them |
| **Auto-Restart** | Starts the server again if it crashes |
| **Firewall Ports** | **Apply Rules** opens the ports in Windows Firewall |
| **Live Console** | What the server is saying. Type commands in the box underneath |

The gear next to a server in the list lets you **Edit Launch Settings**, **Open Server Folder** or **Delete Server**. Deleting removes it from RSM's list; the files stay on your disk.

## Letting friends connect

Two doors are usually in the way.

1. **Windows Firewall** on your computer. On the server's screen, click **Apply Rules** (RSM must be running as Administrator).
2. **Your router**, only for friends outside your home. Sign in to the router (the address and password are often on a sticker on it), find **Port forwarding**, and forward the ports listed on your game's page to your computer's local address. Router menus differ, so your router's manual is the best guide.

Friends on your home network connect to your computer's local address. Friends elsewhere use your public address, which you can find by searching "what is my IP". Share it only with people you trust.

!!! danger "Never forward the command ports"
    Ports marked RCON, Telnet or API let someone control your server. RSM uses them on your own computer only.

## Running several servers

You can run as many servers as your computer can handle, of the same game or different games. Each one needs **its own folder** and **its own ports**. Valheim, Rust and Palworld get both automatically. For other games, check that no two servers share a port number, including the RCON or API port.

If you close or restart RSM while servers are running, it finds them again and matches each one to its own entry. If it cannot be sure which program is which, it says so in the log on **Network Home** and leaves them unlinked instead of guessing.

## Changing settings and backups

Click **Edit Config**, change what you need, and press **Save Changes** (or Ctrl+S). RSM saves a backup copy of the old file first. Restart the server for changes to take effect.

![The settings editor](assets/images/server-dets/configEdit.png)

Backups go to `Desktop\RSM-Files\RSM-Backups`. You can change that in **App Settings**.

## Next

Open the page for your game in [Server guides](servers/index.md). If something is not working, see [Troubleshooting](troubleshooting.md).
