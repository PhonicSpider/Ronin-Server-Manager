# Server guides

Each game has its own page that starts from nothing and ends with friends joining. Pick your game.

If you have never used Ronin Server Manager (RSM), read [Getting Started](../getting-started.md) first.

## All supported games

| Game | RSM can download it | Tested on a real server |
| :--- | :--- | :--- |
| [7 Days to Die](7-days-to-die.md) | Yes | Tested |
| [ARK: Survival Ascended](ark-survival-ascended.md) | Yes | Tested |
| [ARK: Survival Evolved](ark-survival.md) | Yes | Tested |
| [Abiotic Factor](abiotic-factor.md) | Yes | Tested |
| [Arma Reforger](arma-reforger.md) | Yes | Tested |
| [Conan Exiles](conan-exiles.md) | Yes | Tested |
| [Core Keeper](core-keeper.md) | Yes | Tested |
| [Counter-Strike 2](counter-strike-2.md) | Yes | Tested |
| [Don't Starve Together](dont-starve-together.md) | Yes | Tested |
| [Enshrouded](enshrouded.md) | Yes | Tested |
| [Garry's Mod](garrys-mod.md) | Yes | Tested |
| [Icarus](icarus.md) | Yes | Tested |
| [Left 4 Dead 2](left-4-dead-2.md) | Yes | Tested |
| [Minecraft (Java Edition)](minecraft.md) | No, you download it | Partly tested |
| [Palworld](palworld.md) | Yes | Tested |
| [Project Zomboid](project-zomboid.md) | Yes | Tested |
| [Rust](rust.md) | Yes | Tested |
| [Satisfactory](satisfactory.md) | Yes | Tested |
| [Sons of the Forest](sons-of-the-forest.md) | Yes | Tested |
| [Soulmask](soulmask.md) | Yes | Tested |
| [Space Engineers](space-engineers.md) | Yes | Tested |
| [Squad](squad.md) | Yes | Tested |
| [Team Fortress 2](team-fortress-2.md) | Yes | Known problem |
| [Terraria](terraria.md) | No, you download it | Not tested |
| [tModLoader](tmodloader.md) | Yes | Tested |
| [Unturned](unturned.md) | Yes | Tested |
| [V Rising](v-rising.md) | Yes | Tested |
| [Valheim](valheim.md) | Yes | Tested |

"Tested" means the server was started through RSM and the things its page describes were tried. Joining with a player, kicking and banning have not been tested for any game.

![The list of games in RSM](../assets/images/app/game-grid.png){ width="420" }

## Words you will see

| Word | Meaning |
| :--- | :--- |
| **Server files** | The program that hosts the game, separate from the game you play |
| **Executable** | The file that is run to start the server, usually ending in `.exe` |
| **Launch arguments** | Extra options added when the server starts, such as its name or map |
| **Config file** | A text file of game settings |
| **Log** | A file where the server writes what it is doing. RSM shows it in the console |
| **Port** | A numbered door on your computer that network traffic comes through |
| **RCON / Telnet / API** | Ways of sending commands to a running server. Keep these closed to the internet |

## A game that is not listed

Choose **Add Existing Files**, then **Custom / Other**, and fill in the program, its folder and any arguments. RSM can start, stop and watch it, but game-specific buttons and player counts are not available. You can also ask for it in [GitHub Issues](https://github.com/PhonicSpider/Ronin-Server-Manager/issues) or add it yourself, see [Adding a Game](../contributing/new-game.md).

---

!!! info "Game artwork and trademarks"
    Every game listed here, with its artwork, logos and other assets, belongs to the company that made or published it. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by those companies.
