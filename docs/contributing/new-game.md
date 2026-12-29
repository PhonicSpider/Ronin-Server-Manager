# <p style="text-align: center; text-shadow: 0 0 15px rgba(255,69,0,0.5);">🎮 Adding a New Game Server</p>

## The procedure

Follow these seven steps for every new game, in order. The sections after them explain the code.

### 1. Research

Find out who **made and who publishes** the game (its store page or official site). Read the game's **official** server and install documentation, and any rules it sets for using its name and artwork. Note, with the source of each: how the server is downloaded, its licence, whether a login or account is needed, ports, settings files and their keys, where saves live, how it saves and stops, its commands, where its mods come from and how the server is told which to load, and whether it can list players, act on them or show inventories. Community guides fill gaps, and are marked as such.

### 2. Go or no-go

Tell whoever asked for the game about anything awkward before building: a paid download, a licence to accept, no way to send commands.

**Login or account needed:** tell the person who asked, write it on the game's guide, and carry on with every step that does not need the account. Mark the rest `Needs account` until someone can test with one. Nobody creates an account, accepts terms or types a password for someone else.

### 3. Run the real server

Before writing code, run it by hand and note its files, ports, log, and how it stops.

### 4. Build

Config, press image, settings file, setup form, commands, safe stop, backups, player list and the details Citadel receives, with tests. Each is described below.

**The game's press image is its logo, everywhere the game is shown.** Take it from the publisher's press kit or the game's store page and note where it came from. Do not use an emoji or a drawn substitute.

**No press image?** The person who asked for the game provides the picture. Ask for one of these, and build the rest of the game while waiting:

| Format | Size | File limit | Notes |
| :--- | :--- | :--- | :--- |
| PNG (best) | 256 by 256 | 200 KB | A see-through background looks best |
| JPG | 256 by 256 | 200 KB | |
| SVG | Square `viewBox` | 50 KB | A drawing only: no pictures or scripts inside |

Any other format, or a picture that is not square, is turned into a 256 by 256 PNG first. Fit the whole picture inside the square; never stretch or crop off part of a logo.

| Where | What goes there |
| :--- | :--- |
| `public/logos/yourGameLogo.png` (or `.jpg`, `.svg`) | Sized as above, named in `meta.icon`. Shows in Add Server, the install list and the server list |
| `docs/assets/images/games/yourGameLogo.png` | The same file, shown at the top of the game's guide |
| Anywhere added later that shows a game | The same picture |

### 5. Prove it

Test on a real server, through Server Manager:

| Check | What it means |
| :--- | :--- |
| Install | From nothing, on a clean folder |
| Start, Stop, Restart | Stop saves first |
| Commands | Each button, seen to work on the server |
| Save | The world on disk changes |
| Backup and restore | A change is undone by restoring |
| Two servers at once | Both show the right status and get their own commands |
| Player list | With someone in the game |
| Player actions | Kick, ban and the others, on that player |
| Inventory | Matches what the player is carrying |
| Mods | A mod added in the Mods tab is loaded by the server |
| Joining | From the game, with the join password |

If nobody is available for a check, carry on and mark it `Untested`. It stays `Untested` until it has been done. A game is **Supported** once install, start, stop and backup work on a real server.

### 6. Publish

A guide at `docs/servers/your-game.md` written for someone who knows nothing, with this table filled in, a row in `docs/servers/index.md`, an entry in `mkdocs.yml`, and a change log line. Each row is `Tested`, `Untested`, `Not available` or `Needs account`.

The logo is the first line of the guide, and the ownership notice is the last thing on it.

```markdown
![Your Game logo](../assets/images/games/yourGameLogo.png){ width="96" }

# Your Game

## What has been tested

| Check | Result |
| :--- | :--- |
| Install | Untested |
| Start | Untested |
| Stop | Untested |
| Restart | Untested |
| Commands | Untested |
| Save | Untested |
| Backup and restore | Untested |
| Two servers at once | Untested |
| Player list | Untested |
| Player actions | Untested |
| Inventory | Untested |
| Joining | Untested |

---

!!! info "Game artwork and trademarks"
    Your Game and its artwork, logos and other assets belong to Developer and Publisher. Ronin Server Manager does not own any of them, and is not made, endorsed or sponsored by their owners. Names and trademarks belong to their owners.
```

Tell Ronin Citadel about anything new it receives.

### 7. Report

Say what was tested, what was not, where the settings were confirmed and what is waiting on someone. Nothing is committed or released without the owner's OK.

`npm test` fails when a new game is missing its press image, its guide or a row of the table (`tests/game-standard.test.js`).

---

### Step 1--Create the Config File {: .rsm-header }

Copy `public/configs/ServerTemplate.js` and fill it in for your game. Every field is documented inline in the template. Here is the full structure with explanations:

```js
export const yourGame = {

    // ── META ─────────────────────────────────────────────────────────────────
    meta: {
        displayName: "Your Game",          // Shown in the 'Add Server' picker
        icon: "logos/yourGameLogo.png"     // Path relative to /public
    },

    // ── BACKEND ──────────────────────────────────────────────────────────────
    backend: {
        // DIRECT_CONSOLE --RSM spawns the process directly and pipes stdin/stdout.
        //                   Use for Java servers and any EXE where you want live
        //                   console I/O (Minecraft, 7 Days to Die, etc.)
        //
        // POWERSHELL_BRIDGE--RSM launches the EXE hidden via PowerShell, then
        //                     finds the real game PID through a deep search.
        //                     Use for native Windows EXEs that open their own
        //                     window (Space Engineers, Ark, Terraria, etc.)
        category: "POWERSHELL_BRIDGE",

        // Console command RSM sends to list players. null if none.
        playerListCommand: "list",

        // POWERSHELL_BRIDGE only -- lines to drop from the Live Console when
        // tailing this game's log file. Every engine has its own boilerplate
        // (asset loading, periodic stat dumps, telemetry) that's just noise.
        // Each entry is a lowercase substring checked against the line's
        // real message text -- not against the "| " prefix RSM adds for
        // display, since that's added AFTER this filter runs. Leave this an
        // empty array until you've actually run the server and seen real
        // log output -- don't guess at what's noisy.
        logNoisePatterns: [],

        // How RSM asks the game to SAVE and QUIT before it closes the process
        // (Stop / restart). transport is 'stdin', 'rcon', 'webrcon',
        // 'palworld-rest' or 'vrage-remote'; commands are sent in order. Declare
        // one only if you have verified the commands against the game's docs or a
        // real server -- otherwise use null and RSM simply closes the process.
        gracefulStop: { transport: "stdin", commands: ["save", "stop"], timeoutSeconds: 60 }
    },

    // ── SETUP MODAL ──────────────────────────────────────────────────────────
    label: "SERVER EXECUTABLE (GameServer.exe)",  // Label above the EXE path field

    // Controls which input fields appear in the Add Server wizard.
    // 'block' = visible   'none' = hidden
    blocks: {
        path:       'block',   // Main executable path
        workingDir: 'block',   // Working/instance directory
        args:       'block',   // Launch arguments
        log:        'none',    // External log file path  (for POWERSHELL_BRIDGE log tailing)
        port:       'none',    // API / RCON port
        portPass:   'none'     // API / RCON password
    },

    // Placeholder text OR pre-filled default values for each visible field.
    defaults: {
        newName:    "e.g. My Game Server",
        exePath:    "C:\\Servers\\YourGame\\GameServer.exe",
        workingDir: "C:\\Servers\\YourGame",
        customArgs: "-launch -flags",
        logPath:    "C:\\Servers\\YourGame\\Logs",
        portId:     "27020",
        portPass:   "your-password"
    },

    // 'placeholder' = shown as grey hint text
    // 'value'       = pre-filled as an actual value the user can edit
    varInputs: {
        newName:    "placeholder",
        exePath:    "placeholder",
        workingDir: "placeholder",
        customArgs: "value",       // ← pre-fill args so users don't start blank
        logPath:    "placeholder",
        portId:     "placeholder",
        portPass:   "placeholder"
    },

    // ── FIREWALL PORTS (optional) ────────────────────────────────────────────
    // Each entry creates a row in the server panel's Firewall Ports card.
    // Per-server port overrides are saved in servers.json and merged at runtime.
    firewallPorts: [
        { id: 'game',  label: 'Game Port', default: 25565, tcp: true,  udp: true,  description: 'Player connections' },
        { id: 'rcon',  label: 'RCON',      default: 25575, tcp: true,  udp: false, description: 'Admin console' },
    ],

    // ── QUICK ACTIONS (optional) ──────────────────────────────────────────────
    quickActions: [
        { label: 'List Players', command: 'listplayers' },
        { label: 'Save World',   command: 'saveworld' },
    ]
};
```

!!! warning "Working Directory--Multi-Instance Rule"
    Every instance of a game must have a **unique `workingDir`**. RSM uses this path to tell multiple instances of the same EXE apart.

    For games that self-relaunch (like Space Engineers), the `workingDir` value **must also appear somewhere in `customArgs`** (e.g. `-path "C:\Servers\MyInstance"`). This lets the deep PID search match the right process when the parent-child link is broken.

---

### Step 2--Add the Press Image {: .rsm-header }

Save the game's press image, or the one provided, in `public/logos/` at the sizes in [the procedure](#4-build), and name it in `meta.icon`, relative to `/public`. The guide gets a copy in `docs/assets/images/games/`.

```js
icon: "logos/yourGameLogo.png"
```

---

### Step 3--Register in the Index {: .rsm-header }

Open `public/configs/index.js` and add your export in both the import block and the registry object:

```js
// 1. Import your new config
import { yourGame } from './your-game.js';

// 2. Add it to the registry--the key becomes srv.type in the saved server JSON
export const ServerTypeRegistry = {
    'minecraft':        minecraft,
    'space-engineers':  spaceEngineers,
    'terraria':         terraria,
    'ark':              ark,
    'your-game':        yourGame,   // ← add this line
};
```

!!! info "Registry Key Convention"
    Use lowercase kebab-case for the key (e.g. `'seven-days-to-die'`). This value is stored in `servers.json` as `srv.type` and is used everywhere RSM identifies server behaviour.

---

### Step 4--Choose the Category {: .rsm-header }

Set `backend.category` in your config file. That is the only place it is declared: RSM copies the category onto each saved server when it is added and trusts it from then on, so **there is nothing to register in `main.js`**. (Older versions of this guide asked contributors to add the game to a `switch` in `findServType()`. That function now only guesses from the game type for server entries saved before the category was recorded, and it defaults to `POWERSHELL_BRIDGE`.)

#### Which category do I use? {: .rsm-header }

=== ":material-console: DIRECT_CONSOLE"
    RSM spawns the process directly using Node's `child_process.spawn()`. It pipes `stdin` and `stdout` so console output appears in real time and commands can be sent directly.

    **Use when:**

    * The server runs as a single foreground process (Java, most script runners)
    * You want live console output without a log file
    * Commands can be sent by writing to stdin (e.g. `list\n`)

    **Examples:** Minecraft, 7 Days to Die, Terraria

=== ":material-powershell: POWERSHELL_BRIDGE"
    RSM launches the EXE hidden via PowerShell (`Start-Process -WindowStyle Hidden`), captures the spawned PID, then monitors the process via WMIC heartbeat. Console output is read by tailing the server's log file on disk.

    **Use when:**

    * The EXE opens its own GUI window (most native Windows game servers)
    * The server needs to run headless in the background
    * Commands are sent via RCON or an HTTP API (not stdin)

    **Examples:** Space Engineers, Ark

---

### Step 5--Add Quick Actions and a Graceful Stop *(optional)* {: .rsm-header }

Quick actions are one-click buttons that appear in the RSM dashboard when a server is selected. Each entry sends a command through whichever command path the server supports (stdin for `DIRECT_CONSOLE`, RCON/HTTP API for `POWERSHELL_BRIDGE`).

```js
quickActions: [
    { label: 'List Players',  command: 'listplayers' },
    { label: 'Save World',    command: 'saveworld' },
    { label: 'Kick All',      command: 'kickall' },
]
```

| Field | Purpose |
| :--- | :--- |
| `label` | Button text shown in the UI |
| `command` | The exact command string sent to the server |

!!! tip "No Quick Actions?"
    If the game has no interactive console, simply omit the `quickActions` array. The Quick Actions card will not appear for that server type.

#### Graceful stop {: .rsm-header }

When you press **Stop** (or restart a server), RSM first asks the game to save and quit using `backend.gracefulStop`, waits up to `timeoutSeconds` for the process to exit, and only then closes it. Without a plan RSM can only close the process, which loses everything since the last autosave.

| Transport | How the commands are delivered |
| :--- | :--- |
| `stdin` | Written to the server's console (DIRECT_CONSOLE games) |
| `rcon` | Source RCON, using the server's RCON port and password |
| `webrcon` | Rust's WebSocket RCON |
| `palworld-rest` | Palworld REST API: `/v1/api/save`, then `/v1/api/shutdown` with a short countdown |
| `vrage-remote` | Space Engineers Remote API: `DELETE /v1/server` |

!!! warning "Verify before you declare"
    A guessed command does nothing and only delays the stop. Confirm each command against the game's documentation or on a test server, and use `gracefulStop: null` when unsure.

---

### Step 6--Say Where Saves and Join Details Are {: .rsm-header }

Everything RSM knows about one game stays in that game's config.

```js
// Required: what a backup copies. Each entry is [label, full path, names to leave out].
saveLocations: ({ root, read }) => [['World', win.join(root, 'world')]],

// Needed if the game keeps a world: what in a backup shows the world is there
// ("Label/path"). Without it, uninstalling accepts a backup of settings alone.
worldFiles: /^World\//i,

// Optional: the box in Launch Settings for the command port names its port here,
// and `connection` reports that port.
adminPort: 'rcon',

// Needed with connection ports: where each one is changed, so Launch Settings can
// write it. A start-line name (arg), or a file (path) and how to change it (set).
portSettings: { game: { arg: 'port' }, rcon: { path: ({ at }) => at('server.cfg'), set: (text, port) => setLine(text, 'rcon_port', port) } },

// Optional: where the portal reads the world name, player limit and ports.
// Return only what the server's own start line or settings files say.
connection: ({ arg }) => ({ world: arg('world'), players: arg('maxplayers'), ports: { game: arg('port') } }),

// Optional: how to ask a running server to save, and to warn players.
upkeep: {
    save: ['save-all'],
    announce: text => `say ${text}`,
    ownBackups: 'Say here if the game keeps its own backups.',
},
```

| Given to the function | What it is |
| :--- | :--- |
| `arg('name')` | The value after `-name` or `+name` on the start line |
| `root` | The server's folder |
| `read(path)` | A file's text, or an empty string |

Shared readers such as `win.join` come from `public/configs/server-files.js`. The keys under `ports` are the `id`s in `firewallPorts`; a port defined with both `tcp` and `udp` false is never sent to the portal.

---

### Step 7--Say How Players Are Listed {: .rsm-header }

The player list and player window, in the app and on Citadel, come from one block in the config. Leave it out if the game cannot give player names.

```js
players: {
    via: 'rcon',            // 'rcon', 'console', 'palworld', 'vrage'; leave out for the game's own network command
    command: 'list',        // What asks who is on
    parse: yourGameList,    // In player-parsers.js; returns [{ id, name, info }]. Never an IP address
    problem: 'Shown when the list cannot be read.',
    extra: [{ label: 'Level', command: 'level {name}', parse: yourGameValue }],
    inventory: { command: 'inventory {id}', parse: yourGameInventory },
    actions: [{ label: 'Kick', command: 'kick {name}' }, { label: 'Ban', command: 'ban {name}', confirm: true }],
},
```

`{name}` and `{id}` come from the player. `<message>` or another word in angle brackets is typed by the user. Add the reader's test to `tests/player-parsers.test.js` with a reply copied from a real server.

### Step 8--Say Where Mods Come From {: .rsm-header }

If the server loads mods by ID, add a `mods` block to the game's config. That gives the game a **Mods** tab, and nothing else needs changing. Build it from `public/configs/mod-stores.js`:

| The server reads its mods from | Use |
| :--- | :--- |
| A switch on the start line, such as `-mods=1,2` | `startList(CURSEFORGE, { flag: 'mods' })` |
| One value on the start line, such as a collection | `startOne(STEAM, { flag: '+host_workshop_collection' })` |
| A list inside a JSON file | `jsonList(REFORGER, { file, at: 'game.mods' })` |
| Any other settings file | `fileMods({ sources, file, read, write })` |

`STEAM`, `MODIO`, `CURSEFORGE` and `REFORGER` are ready made. For another source, name it and say what a valid ID looks like:

```js
import { modSource, startList } from './mod-stores.js';

const THUNDERSTORE = modSource({
    id: 'thunderstore',
    label: 'Thunderstore',                 // Shown in the Source list
    hint: 'Use the package name.',         // Shown under the box
    pattern: /^[\w-]{3,80}$/,              // Anything else is refused
});

export const yourGame = {
    mods: startList(THUNDERSTORE, { flag: 'mods' }),
};
```

`file(server, io)` answers the settings file's full path, or nothing when it cannot be known yet. `read(text)` answers `[{ source, id, name }]` and `write(text, mods)` answers the whole new file, keeping everything it did not change. A pattern must refuse anything that could change the file or start line around it. Look at `space-engineers.js` and `project-zomboid.js` for worked examples, and add tests to `tests/mods.test.js`.

---

<p align="center"><i>Finish with the <a href="checklist.md">Checklist</a> before opening a PR.</i></p>
