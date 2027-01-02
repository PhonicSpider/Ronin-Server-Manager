# Change log

## 1.12.57 (January 2027)

- **Plugins** for Rust, Team Fortress 2, Left 4 Dead 2 and Counter-Strike 2, with loader updates.
- **Minecraft** servers set up from scratch: plain, modded or a modpack, with mods from Modrinth.
- **Files from Citadel**, off until you turn it on, with a second switch for programs and scripts.
- **Scheduled messages and commands** can be managed from Citadel, and History says when one was not sent.
- **New app icon.**

The changes of each test version follow.

### 1.12.57

- A scheduled message or command that cannot be sent is now listed in History with the reason, and in the server's activity on Citadel.
- New Server Manager app icon.
- Tidied the project: the app's code now sits in folders under src/. Nothing changes in how it works.

### 1.12.56-beta

- Citadel file access: a file's short Windows name can no longer be used to get past the protections.

### 1.12.55-beta

- Citadel's file manager: browse, download, upload, rename and delete in a server's folder, once turned on in App Settings. A second switch is needed for programs and scripts. Both are off by default.

### 1.12.54-beta

- The Mods tab says when Oxide, SourceMod or CounterStrikeSharp has a newer version, and updates it. Your plugins and settings stay.

### 1.12.53-beta
- Add Server, Minecraft (Java) can now set up a server from scratch: plain, Fabric or NeoForge for your own mods, or a modpack from Modrinth or a `.mrpack` or server file on this PC.
- The Mods tab of a Fabric or NeoForge server shows the installed mods as picture tiles, with adding (and what a mod needs), removing and updating.
- Quick setup for Minecraft now asks how much memory to give the server.

### 1.12.52-beta

- A badly made Counter-Strike 2 plugin zip can no longer remove other plugins or CounterStrikeSharp.
- Shared libraries in a plugin zip are no longer installed as plugins.
- If a Counter-Strike 2 update changes gameinfo.gi too much to switch plugins back on, the server still starts and its history says why.

### 1.12.51-beta

- Team Fortress 2, Left 4 Dead 2 and Counter-Strike 2 servers have a Mods tab: add SourceMod or CounterStrikeSharp, then plugin files you have downloaded.
- Backups of these servers now include their plugins and plugin settings.

### 1.12.50-beta

- A Rust server can no longer be started or updated while Oxide is being added to it.
- Removing Oxide now works when two Rust servers share one folder.
- What is added and removed on a Rust server's Mods tab now shows in its history.

### 1.12.49-beta

- Citadel can show and change scheduled messages and commands, once its website update is out. A command needs permission to use the console there, and a text with a password in it stays on this PC.

### 1.12.48-beta

- Rust servers have a Mods tab for plugins: add Oxide, add plugin files from your PC, and remove them. Server Manager puts Oxide back after it updates the server.
- A Rust backup now includes Oxide's plugins and settings.

## 1.12.47 (January 2027)

The first full release since 1.11.0. Everything below was tried out in the 1.12 test versions.

**Important:** in 1.11.0, updating a server could replace your settings file with the one that comes with the download. 1.12 puts your settings back after every update.

- **A new server page.** Players beside the console, quick actions, and what you can do with a player.
- **Countdowns and schedules.** Restart or update with warnings in game, and schedule restarts, updates, backups, messages and commands.
- **Games can update themselves**, only when you choose it.
- **History** for each server: players, load, crashes and disk space over 30 days.
- **Mods tab** for games that take mod IDs.
- **Four more games:** Arma Reforger, Icarus, Squad and tModLoader.
- **PC health** card and clearer reasons when a server will not load.
- **Server Manager updates itself** from a button in the sidebar.

The changes of each test version follow.

### 1.12.47
- A schedule saved at the moment a one-time message or command was sent is no longer lost.
- When Citadel's schedule list is full, it now says that messages and commands made in Server Manager count too.

### 1.12.46
- Schedules can now send players a message or run a console command: every day, on chosen days, once or every few hours, while the server is running. They are made in Server Manager; Citadel does not show or change them. A command that would make clickable text is refused.

### 1.12.45
- The hourly disk space check reads only the latest history, so it no longer risks a pause on a PC with many servers.

### 1.12.44
- Fixed: deleting a server through the local API left its history, including player names, on the PC.

### 1.12.41-beta
- A running server's uptime no longer restarts from zero after another server is added or changed.

### 1.12.40-beta
- A refused Palworld kick or ban now says what to check instead of "status code 400".
- The README no longer lists an RCON port for Palworld, which uses its REST API.

### 1.12.39-beta
- Start-up time is now recorded for more games, such as Conan Exiles.

### 1.12.38-beta
- A Minecraft server's history now records players when RCON is off, by asking in its console every 5 minutes.

### 1.12.37-beta
- When Epic's sign-in service turns a 7 Days to Die server away, the console now says so instead of the server only going offline.

### 1.12.36-beta
- Citadel can clear a server's history, only when this PC allows upkeep changes from Citadel. The website side is not built yet.

### 1.12.35-beta
- New History tab on each server: players, time played, processor, memory, crashes, starts, updates, backups, start-up time and disk space over the last 30 days. Kept on this PC only, with a Clear history button.

### 1.12.34-beta
- Fixed: a server whose update failed part way could still be started by the start-after-reboot queue.

### 1.12.33-beta
- Fixed: if one settings file could not be put back after an update, the others were not put back either.

### 1.12.32-beta
- Fixed: an update that ran into another game being installed left its server stopped. Nothing is stopped now, and a countdown waits for the install to finish.

### 1.12.31-beta
- Fixed: a server still waiting to start after a reboot could be updated and then started while the download was running.

### 1.12.30-beta
- Fixed: "Update when no one is on" never saw a Project Zomboid server as empty, so it never updated.

### 1.12.29-beta
- Fixed: updating a server could replace your settings file with the one that comes with the download (seen with tModLoader). Your settings files are now put back after every update.

### 1.12.28-beta
- Fixed: installing or updating another server restarted the wait for an empty server, so an update could keep being put off.

### 1.12.27-beta
- Game updates can now happen on their own. On a server's Upkeep tab, choose Tell me (as before), Update when no one is on, or Update after a countdown.

### 1.12.26-beta
- Updated a part the app updater uses (js-yaml) to close a security issue.

### 1.12.25-beta
- Space Engineers now says it can take about a minute to shut down: under Shutdown, and when you restart or schedule a restart.

### 1.12.24-beta
- Long console lines are no longer cut in the logs kept for Citadel. Passwords and addresses are still hidden first.

### 1.12.23-beta
- Fixed: the test builds 1.12.17 to 1.12.22 stopped while opening.

### 1.12.22-beta
- The port boxes no longer run into their TCP tick boxes.

### 1.12.21-beta
- A server's launch settings are now a card on its Settings tab, beside its ports, folder and Delete button. The cog in the server list is gone.

### 1.12.20-beta
- The box for adding a warning time no longer adds a number on every press of its arrows. Set the minutes, then press Add or Enter.
- The titles in the schedule windows are readable.
- The Upkeep tab puts its cards in two columns on a wide window.
- The reminder about starting after a restart now says where the setting is: App Settings, System Behavior.

### 1.12.19-beta
- Restart and update now ask when: in 5 minutes (the default), now, after a number of minutes, or at a date and time. Players are warned at the times you pick, and a running countdown can be delayed or cancelled.
- Schedules: restart, update or back up once, every day or on chosen days. The daily restart you already had is the first row. Scheduled restarts are free.
- Server Manager is ready for the same controls on Citadel, which needs a newer Citadel.

### 1.12.18-beta
- Server Manager tells Citadel when a server starts, stops, crashes or is closed without saving, when a restart, update or backup fails, and when a game or Server Manager update is found. Citadel uses this for Discord alerts, which need a newer Citadel and are off until you turn them on there.
- Server Manager keeps looking for its own updates after it has found one.

### 1.12.17-beta
- Citadel now says why it could not start, stop or restart a server (needs Administrator, being updated, still loading) instead of saying the signal was sent.
- Citadel can no longer close a server that is still loading and cannot save. Force Kill still can.

### 1.12.16-beta
- Citadel can check why a server will not load: missing files, Java, ports already in use, ports nothing is listening on, and Windows Firewall rules. It follows the PC health switch, and Citadel needs to be newer to show it.
- The PC health card now checks the network connection.

### 1.12.15-beta
- Server Manager keeps the last 24 hours of each server's console, and of its own warnings, on this PC. Passwords are hidden and other people's IP addresses become "Player A", "Player B" and so on. Showing it on Citadel needs a newer Citadel.
- The health report sent to Citadel now includes this PC's home network address.

### 1.12.14-beta
- The Windows support health check now gives an answer on Windows Server 2016, 2019, 2022 and 2025.

### 1.12.13-beta
- Citadel can show this PC's health checks. It is off until you turn it on in the Ronin Citadel Portal settings.
- Server Manager tells Citadel the Windows version and which of its switches are on, so problems are easier to track down.

### 1.12.12-beta
- Machine Overview has a PC health card: disk space, memory, waiting restarts, sleep settings, firewall, unexpected shutdowns and Windows support. It only reads, needs no administrator rights and changes nothing.

### 1.12.11-beta
- Server Manager reads the network speed and each server's connections itself. It no longer runs PowerShell or netstat in the background for them, which security software can object to.
- The network speed Citadel shows for this PC no longer counts the same traffic several times.
- The drive list sent to Citadel is read the same way.

### 1.12.10-beta
- Server Manager no longer pauses for half a second every 2 seconds while reading the network speed.
- The network graph shows real speeds. It read zero when the adapter had a space in its name, such as "Ethernet 2".

### 1.12.9-beta
- Shutting down ARK: Survival Ascended while it is still loading now asks first, because it cannot save yet.
- ARK: Survival Ascended no longer shows Ready to play before it has finished loading.

### 1.12.8-beta
- Shutting down a server that is slow to answer, such as ARK just after it starts, now saves the world first. Server Manager gave up after 3 seconds and closed it without saving.

### 1.12.7-beta
- The Settings tab for a Don't Starve Together server now opens its cluster.ini. It looked in the wrong folder.

### 1.12.6-beta
- Project Zomboid Build 42 mods added in the Mods tab now load. The game downloaded them but did not use them.

### 1.12.5-beta
- The first game you install on a new PC no longer fails. It worked only on the second try.

### 1.12.4-beta
- New Mods tab: paste a mod's ID and Server Manager adds it to the server's settings. For Space Engineers, Project Zomboid, Don't Starve Together, Unturned, Arma Reforger, Garry's Mod, ARK: Survival Ascended and Soulmask. Stop the server first; changed files are backed up.

### 1.12.3-beta
- A newly added server has Auto-restart switched on. Servers you already have are not changed.

### 1.12.2-beta
- The port forwarding notice says that only you, the host, may need to forward ports. Friends change nothing.

### Fixes
- CPU, RAM and connections now include everything a server started, so games launched by a batch file no longer show a few MB.
- Deleting a server closes its firewall ports, and can delete the files of a server Server Manager downloaded (the world is backed up first).
- The "Ready to play" card closes when you shut a server down, and only says it stopped when nobody asked.

### Updates
- Servers that Server Manager downloaded are checked for game updates at startup and every 6 hours. One with a newer version is marked in the sidebar and gets an Update game button. Nothing updates by itself.
- A button in the sidebar appears when there is an update: download it, then restart to install.
- Installing an update no longer opens the setup wizard. Server Manager closes, updates and reopens by itself.
- Server Manager now looks for its updates every 6 hours, not only when it starts.

### What's new popup
- After an update, or when there is news, a popup lists what changed in Server Manager and Ronin Citadel. The What's New button opens it any time.
- Until this PC is connected to Citadel, it also shows what Citadel does.
- Citadel's news is read from ronincitadel.com.

### A new server page, and players
- Status, Start and Shutdown stay at the top. The console sits beside the player list and quick actions, which scroll on their own. Firewall ports, Auto-Restart and Edit Config moved to a Settings tab.
- Select a player to see what the game reports about them, their inventory where the game has one (Minecraft, 7 Days to Die), and what you can do: kick, ban, make admin and more, depending on the game.
- Minecraft needs RCON turned on for the player list. Quick setup turns it on.
- Ronin Citadel can ask for the same player list, details and actions.

### Four more games
- Arma Reforger, Icarus, Squad and tModLoader, each with a short setup form and a guide. All were run on a real server.
- tModLoader is downloaded from its makers' release page and checked against its published checksum. The Update button works for it too.

### Launch Settings
- Warns when a port typed there does not match the game's own settings, or when two servers would use the same port. Nothing is changed unless you press the button.
- When a port there differs from the game's own settings, a button writes it into the settings. Stop the server first.
- Plainer layout: the port and password come first, with a line saying what each is for. File paths and start-up options are under Advanced.

### Settings from Ronin Citadel
- The portal can view and save a server's settings files, only after you tick "Allow settings editing from Citadel" on the server PC. A backup is made before every save and passwords are hidden.

### Adding and removing servers from Ronin Citadel
- The portal can install a new server, only after you tick "Allow adding and removing servers from Citadel" on the server PC.
- The portal can remove a stopped server. Files are kept unless uninstall is chosen. Uninstall only deletes a folder Server Manager downloaded, and only after the world is backed up.
- The portal can show backups and schedules. With "Allow restore, updates and schedules from Citadel" ticked, it can also change the schedule, restore a backup and update a game.
- The portal can show what Server Manager did by itself: automatic backups, crashes, restarts and updates.

### Server commands
- Many more command buttons for each game. A command that needs a name or number goes to the console box to be filled in, and commands that stop a server or remove someone ask first.
- Palworld now uses its REST API for commands, warnings and saves. RCON is deprecated by the game's maker and is no longer set up.
- Valheim, Enshrouded, Icarus, Core Keeper, Sons of the Forest, Abiotic Factor, Arma Reforger and Unturned give other programs no way to send commands, so they have no buttons.

### Fixes
- Squad setup now has a box for a join password.
- Console commands now reach games that read two-byte text (tModLoader).
- The console follows games that start a new log folder on every run.

## 1.11.0 (December 26, 2026)

### Setting up a server
- A short form for each game writes the settings files, picks ports and passwords, and opens the firewall. Nothing to type on a command line.
- A "Ready to play" panel shows when the server is up and how friends can join.
- Existing worlds, maps, mods and settings are kept when you set up a folder you already have.
- Added Core Keeper, Don't Starve Together, Left 4 Dead 2 and Unturned, and three other Source engine games. Game pictures added.

### Backups, updates and schedules
- New Upkeep tab on every server: back up now or on a timer, keep a set number, and restore.
- Update the game with one click. A backup is made first.
- Restart every day at a set time, with a warning to players.
- Start a server after the PC reboots.
- "Back up everything" packs your servers, settings and worlds into one file for a new computer.

### Ronin Citadel
- Link your PC by pasting one connection code.
- The portal can show the whole machine, each server, players, online time, backups, schedules and join details.
- Back up, force kill, restart if it crashes and quick actions from the web.
- Passwords are hidden from console text before it leaves your PC.

### Running several servers
- Identical servers are told apart after RSM restarts, so controls reach the right one.
- Servers no longer take each other's ports or commands.
- A server started during a process check is no longer reported as stopped.

### Security
- Tighter checks on the local API, the portal connection and the app window.
- Config file changes are limited to this PC.
- A server that cannot be read is never deleted from the portal by mistake.

### Fixes
- Blank port boxes on the Add screen, the RCON password on the start-up line, an empty Valheim join password, ARK never showing Ready to play, and Sons of the Forest quitting on its first start.

## 1.10.0 and earlier

See the [Releases page](https://github.com/PhonicSpider/Ronin-Server-Manager/releases).
