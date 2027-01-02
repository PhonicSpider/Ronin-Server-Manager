# Control from the web (Ronin Citadel)

!!! info "Needs Server Manager 1.11.0 or newer"
    Older versions have no box for a connection code and do not hide passwords in console text. Update first: **App Settings**, then **Check for Updates**.

Ronin Citadel is a website that shows your servers and lets you start, stop and watch them from a phone or another computer. It is still being tested. RSM works fully without it.

![The portal settings in Server Manager](assets/images/app/portal.png){ width="620" }

## Connect in three steps

1. **In the portal**, open your machine, click **Setup**, give the token a name (for example *Home PC*) and click **Generate token**. Click **Copy connection code**. You need to be the owner of the organisation to do this.
2. **In Server Manager**, open **App Settings** and find **Ronin Citadel Portal**. Paste into **Connection code** and click **Connect**.
3. RSM asks **Connect to ronincitadel.com?** Click **Connect**.

The line above the box then says **Connected to** your organisation and machine. You do not need to open any ports on your router: RSM connects outward to the portal.

!!! danger "Treat the connection code like a password"
    Anyone who has it can pretend to be your PC. It is shown only once. Never paste a code that someone else sends you: their website would be able to control your servers.

## What the status line means

| It says | What to do |
| :--- | :--- |
| **Connected to ...** | Nothing. It works |
| **Connecting…** | Wait a few seconds |
| **Cannot reach the portal. Trying again.** | Check your internet connection. RSM keeps trying |
| **The portal refused this code.** | The token was removed or replaced. Make a new code |
| **The portal does not know this organisation or machine.** | The machine was renamed or removed in the portal. Make a new code |
| **Another Server Manager is using this machine.** | Two PCs have the same code. Give each PC its own machine in the portal |
| **That is not a complete connection code.** | Some of it was missed when copying. Copy it again |

## Disconnect

Click **Disconnect** to stop the link. Your settings are kept, so **Connect** brings it back without a new code.

## Advanced

**Advanced** holds the same details one by one, for older setups or a portal that does not offer a code yet. A saved token is never shown again. If you change an address there, type the token again.

## What the portal can do

- **Overview:** the whole PC's CPU, memory, network and drives, a tile for each server, backups, and recent errors and warnings.
- **A page for each server:** CPU, RAM, players and how long it has been online.
- **History:** players, load, crashes and disk space over 30 days, as on the [History tab](history.md). Needs 1.12.35 or newer.
- **Controls:** Start, Restart, Stop, Force kill, Back up, and **Restart if it crashes**.
- **Console:** watch it live, send commands, or pick one from **Quick actions**.
- **Details:** backup and schedule settings, the ports players use, the world name and the player limit. A dash means RSM could not find it for that game. Changing schedules needs a switch on your PC (see below).
- **Firewall:** view and change the Windows Firewall rules RSM looks after.

On a phone, a server page splits into **Stats** and **Details** tabs.

A command with a blank in it, such as `kick <player>`, has to be filled in before it is sent.

Passwords that RSM knows are hidden from console text before it leaves your PC.

An older Server Manager does not send everything, so some figures show a dash and some controls are hidden.

## Extra switches on your PC

These are off until you tick them in **App Settings** under **Ronin Citadel Portal**. They need a Server Manager newer than 1.11.0.

| Tick | What the portal can then do |
| :--- | :--- |
| **Allow settings editing from Citadel** | View and change a server's settings files. Passwords are hidden, and a backup is made before every save |
| **Allow adding and removing servers from Citadel** | Install a new server, and remove a stopped one |
| **Allow restore, updates and schedules from Citadel** | Change schedules, restore a backup to a stopped server, update a game, and clear a server's history. A restart countdown and cancelling one work without it |
| **Allow file access from Citadel** | Browse a server's folder, download and upload files up to 100 MB, make folders, rename and delete. Deleted and replaced files go to the Recycle Bin. Needs 1.12.57 beta or newer |
| **Also allow programs and scripts** | Lets uploads and renames include programs, mods and scripts, and lets database files be downloaded. Without it only settings, text, pictures and world files go up |
| **Show this PC's health checks on Citadel** | See the results of the PC health card: each check's result and one sentence about it. Needs 1.12.13 or newer |

Removing a server keeps its files. Choosing to uninstall it as well deletes the folder, and only if Server Manager downloaded it after this version, no other server uses it, and its world could be backed up first. Mods and other extra files in that folder are not in the backup.

With file access on, anyone you allow on Citadel can read the files in a server's folder. Passwords that Server Manager can find in text files are hidden and a few password files are never sent, but other files can still hold secrets. Uploaded programs and mods run on this PC. Worlds kept outside the server folder are not shown.

## What Server Manager tells Citadel for alerts

While connected, Server Manager tells Citadel when:

- a server starts, stops, crashes, does not start, or is closed without saving
- it restarts a server by itself (after a crash, on schedule or after the PC reboots), or that fails
- a game update is found, finishes or fails, or an automatic backup fails
- a new Server Manager is found or installed
- a countdown starts, is delayed, is cancelled or is given up, with the time it ends

Each message is only which server, the time and a short code. No names of players, console text, passwords, addresses or folders. The last 24 hours (at most 1,000) are kept on your PC so nothing is missed if the connection drops. Citadel uses them for Discord alerts, which are off until you turn them on there. Needs Server Manager 1.12.18 or newer.

## Email alerts and webhooks {#alerts}

Open your organisation's page in Citadel and choose **Email and webhooks** under Alerts. Anyone who can see game servers can turn on email alerts for themselves: pick what to hear about and which servers. Several things at once arrive in one email, with no more than 10 a day.

The owner can also add a **webhook**. Paste a Discord channel's webhook address to post alerts there without a bot, or the address of your own tool. Your own tool gets JSON signed as the Standard Webhooks specification describes, with a secret shown once when you add it. The address must be a public `https` address.

Server alerts need Server Manager 1.12 or newer. A PC going offline is noticed with any version.

## Discord

Citadel can send your server alerts to Discord, and people can start, stop and restart servers from there. It needs a Discord bot that supports Citadel, and Server Manager 1.12.18 or newer.

1. **The owner connects the bot.** On your organisation's **Discord** page in Citadel, make a connection, get the code and give it to the bot. Then choose which servers send alerts and which accept commands. Both are off until you turn them on.
2. **Each person links their Discord.** In their Citadel account settings they ask for a code, give it to the bot in Discord, then confirm on the same page.

A command from Discord only works if that person's role in Citadel lets them start and stop servers. Stop and restart ask you to confirm in Discord. A server that is still loading is not closed.

## PC health

The home screen has a **PC health** card. Press **Check this PC** and it looks at disk space, memory, updates waiting for a restart, sleep settings, Windows Firewall, unexpected shutdowns and how long your Windows gets security updates. It only reads, changes nothing and needs no administrator rights. A check it cannot read says **Not checked**, never **OK**. Needs 1.12.12 or newer.

## Who can do what

These are the roles as they come. The owner can change what Viewer, Moderator and Admin may do, add roles of their own, and give one person extra permissions.

| Role in your organisation | Can do |
| :--- | :--- |
| **Viewer** | See the organisation and its PCs, not the game servers |
| **Moderator** | Look only: servers, players and machine figures |
| **Admin** | Also start, stop, restart, force kill, back up, auto-restart, console and commands, and firewall |
| **Owner** | Everything, including adding machines and **Setup** |
