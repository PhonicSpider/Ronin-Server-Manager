# Backups, updates and schedules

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

**Update game…** asks when: now, after a countdown or at a date and time. When it starts it stops the server, backs it up, downloads the new version and starts it again. Servers that share one game folder are all stopped for it. If the backup cannot be made, nothing is changed and the servers start again. If the download fails, they stay stopped.

RSM cannot do this for Minecraft or Terraria (download the new server from their websites), or for a copy installed through your own Steam library (Steam updates that one).

## Restart or update with a countdown

!!! info "Needs Server Manager 1.12.19 or newer"

Click **Restart server…** or **Update game…** and choose:

- **In 5 minutes**, which is already chosen
- **Now**, with no warning
- a number of minutes, up to 1440 (one day)
- a date and time. More than a day ahead is saved as a one-time schedule.

Pick how many minutes before the end the players are warned. While the countdown runs, a bar at the top of the server shows the time left, with **Delay** and **Cancel**. Players are told when you delay or cancel. Stopping or restarting the server yourself cancels it, and so does closing Server Manager.

A countdown that ends while the server is still loading waits until it has loaded. If a backup or update is running, it waits up to 30 minutes and then gives up.

Space Engineers can take about a minute to shut down, so its restarts take that much longer. Server Manager says so when you pick one.

## Schedules

!!! info "Needs Server Manager 1.12.19 or newer"

Long-running servers often slow down, so a daily restart at a quiet hour helps. Click **Add a schedule** for a restart, update or backup, **every day**, on **chosen days** or **once**. A server can have up to 20.

- A restart or update counts down first, starting at your largest warning time.
- A scheduled restart needs the server to be running. A server you stopped yourself is never started by it.
- A scheduled backup also runs while the server is stopped. A scheduled update on a stopped server leaves it stopped.
- Times use this PC's clock. A time missed while the PC was off or asleep is skipped, not run late.

The restart is backed up while the server is stopped.

## Games that cannot warn players

Some games have no command for a message, including Valheim, Satisfactory, Enshrouded, Icarus, Unturned, Arma Reforger, Abiotic Factor, Core Keeper, Soulmask and Sons of the Forest. Server Manager says so before you start a countdown. Tell your players another way.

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
