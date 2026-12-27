# RSM Upkeep (stage 1): design

## What this is for

Someone who knows nothing about servers should not lose a world, fall behind a game patch, or find their servers off after a reboot.

Stage 1 adds four things to every server: backups, game updates, daily restarts and "start after PC reboot".

Later stages, not designed here: PC health and the "why can't my friends join?" check (stage 2), then ArkenBot and alerts (stage 3).

## Where it lives

```
Home
  My SE Server    backed up 2h ago, restarts 5:00
  Minecraft       never backed up         [Back up]
  [Back up all]

Server page > Upkeep tab
  Backups          [Back up now] [Restore]
                   every [ 6 ] hours, keep [ 10 ]
  Updates          [Update game]
  Restart daily    [ ] at [05:00]
  Start after PC reboot  [ ]
```

Settings are changed on the server's page. Home only shows status and the two one-press actions.

## Backups

**Use the game's own backups where it has them.** RSM does not run a second timer on top. The Upkeep tab shows the game's own setting (how often, how many) and lets the owner change it.

| Game's own automatic backups | Games |
|---|---|
| Yes | Valheim, Project Zomboid, Space Engineers, Rust, V Rising, Palworld, Soulmask, Conan Exiles |
| None | Minecraft (without mods) |
| Only the previous save | Terraria |
| No world to back up | Garry's Mod, Team Fortress 2, Counter-Strike 2, Left 4 Dead 2 |
| Not checked yet | ARK (both), 7 Days to Die, Enshrouded, Abiotic Factor, Don't Starve Together, Satisfactory, Sons of the Forest, Core Keeper, Unturned |

"Yes" comes from each game's config file on this PC or its published options. Every row is confirmed on a test install before RSM relies on it. A game found to have none gets RSM's timed backups.

**What RSM still does for every game with a world:** a "Back up now" button, a copy before an update, and one-press restore. On the Upkeep tab, "every __ hours, keep __" drives RSM's timer only for games without their own.

**What gets copied.** The world, player data and settings files, not the whole game. Each game's config file gets a `saves` entry saying where those are. Many games keep them outside the server folder (Documents, AppData), so the entry can name those places. RSM shows the folders it will copy, and the owner can change them.

**A game whose location has not been checked on a real install** shows "choose the save folder" instead of guessing.

**While the server is running.** If the game has a save command, RSM sends it first. If it has none, the backup is marked "taken while running". The backup taken before a restart or update happens after the server stops, so it is always clean.

**Format and place.** One zip per backup, made with the zip library built into Windows (.NET, run through PowerShell; no new dependency. `tar.exe` was tried first and cannot rename entries). Default place: `Desktop\RSM-Files\Servers\Backups\<server name>\`, changeable to another drive. RSM checks free space first.

**Keeping.** The newest N per server (default 10). Older ones are deleted only after a new backup has succeeded. RSM only deletes files it made and listed.

**Restore.** Needs the server stopped. RSM first saves a copy of the current world ("before restore"), which the keep-N rule never removes. Then it puts the chosen backup in place.

## Back up everything

One button in App Settings makes a single compressed file holding RSM's server list and settings, and every server's settings files and worlds. It is for moving to a new PC or surviving a dead drive, so it can be saved to another drive.

- Games are not included. They are downloaded again.
- Passwords and tokens that Windows encrypted for this PC do not work on another one, so RSM asks for them again after a restore.
- The file holds game passwords from the settings files. RSM says to keep it private.
- Running servers are saved first where the game allows it. Otherwise they are marked "taken while running".

## Updates

"Update game" warns players, stops the server, backs up, runs SteamCMD `app_update`, then starts it again if it was running.

- No `validate` on update, because it can overwrite files the owner changed.
- Two servers that share one install (the two Space Engineers servers can) are both stopped and both restarted.
- Games not on Steam (Minecraft) say how to update instead of showing the button.
- If the update fails, the server stays stopped, the message says why, and the backup is there.

## Daily restart

Off by default. Players get a warning 10 and 1 minutes before, on games with an in-game message command. The order is: warn, stop, back up, start.

If RSM was closed or the PC asleep at that time, it skips that day. It never runs late. A server the owner stopped is not started by a schedule.

## Start after PC reboot

Per server, off by default. Ticked servers start one at a time, each waiting until the one before says it is ready (or ten minutes pass).

Before each start RSM checks free memory against what that server used last time. If there is not enough, it stops the queue and says which servers are waiting and why.

This needs Windows to be signed in and RSM set to launch with Windows. The tick box says so.

## Rules that apply to all of it

- One job at a time per server. A second request is refused with the reason.
- Schedules run in the main process, so they work when the window is closed to the tray.
- Every action is written to that server's log.
- A failed scheduled backup shows on Home until the next success.
- Each action is also available through the local API, so ArkenBot can use it in stage 3. Restore stays on this computer only.
- Never test against the owner's real servers or worlds.

## Approaches considered

| Way | Good | Bad |
|---|---|---|
| Each game says where its saves are (**picked**) | Small, fast backups; one press | Each of 24 games must be checked |
| Zip the whole server folder | No per-game work | Very large and slow, and misses saves kept elsewhere |
| Owner picks the folder | Simple to build | Asks a beginner the one thing they do not know |

The third is kept as the fallback for unchecked games.

## For stage 3: ArkenBot

arkenbot.app does not show how the bot reaches a PC. RSM's API only listens on this computer unless LAN access is turned on. If ArkenBot is hosted elsewhere it cannot reach RSM without an open router port, so the likely answer is for RSM to connect out to ArkenBot. T0x needs to say how it connects today, and both sides have to agree the messages.

## Left to the builder

Screen details, file names inside the zip, and how the schedule is stored.
