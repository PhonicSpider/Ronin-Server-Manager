# Backups, updates and schedules

!!! warning "Not in the download yet"
    This page describes the next version. The current download, 1.10.0, does not have this.

Open a server and click the **Upkeep** tab. Everything on it is per server.

## Backups

A backup is a copy of your world and the server's settings, so a mistake, a griefer or a bad update can be undone.

![The Upkeep tab](assets/images/app/upkeep.png)

- **Back up now** makes one straight away. The **Network Home** screen has the same button for every server, and **Back up all**.
- **Every __ hours** makes them on their own while the server is running. Leave it empty to turn that off.
- **Keep** is how many are kept. When there are more, the oldest is removed.

Backups are saved in `Desktop\RSM-Files\Servers\Backups`, one folder per server. Open **What is copied, and where to** to see the exact folders, or to send backups somewhere else, such as another drive. A backup on the same drive as the server does not protect you if that drive dies.

Many games also make their own backups. RSM says so on the Upkeep tab, and its timer is then an extra that you can leave off.

!!! tip "If the folders listed are wrong"
    Click **Choose the world folder myself** and pick the folder your world is in.

### Putting a world back

1. Shut the server down.
2. On the **Upkeep** tab, click **Restore** next to the backup you want.

RSM first copies the world you have now, marked **before a restore**, so you can change your mind.

## Game updates

**Update game** warns the players, stops the server, backs it up, downloads the new version and starts it again. Servers that share one game folder are all stopped for it. If the backup cannot be made, nothing is changed and the servers start again. If the download fails, they stay stopped.

RSM cannot do this for Minecraft or Terraria (download the new server from their websites), or for a copy installed through your own Steam library (Steam updates that one).

## Restart every day

Long-running servers often slow down. Turn on **Restart every day at** and pick a quiet hour. Players get a warning 10 minutes and 1 minute before, where the game allows messages. The world is backed up while the server is stopped. A server you stopped yourself is never started by this.

## Start after the PC restarts

Turn on **Start this server after the PC restarts** for the servers you want back after a Windows update or a power cut. You also need **Launch Manager on Windows Startup** (in **App Settings**), and Windows must be signed in.

Servers start one at a time. RSM skips one if there does not seem to be enough free memory, and says so in its console.

## Back up everything

In **App Settings**, **Back up everything** makes one zip file with your server list, their settings and ports, RSM's own settings and, if the box is ticked, the worlds. Games are not included because they can be downloaded again.

On a new computer, install RSM and click **Bring in a backup**. It adds the servers you do not already have and never writes over files that exist. Before any world is unpacked, RSM lists the folders it will go into and asks you. Then:

1. Enter your API key again, and [connect to the portal](portal.md) again, if you use them. They are locked to the old computer and are not in the file.
2. Open each server's **Upkeep** tab and click **Update game** to download it.

!!! danger "Keep this file private"
    It holds your server passwords. Only bring in a file you made yourself, because it says which programs RSM should run.
