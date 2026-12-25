# :material-wrench: Counter-Strike 2 {: .rsm-header }

!!! abstract "PowerShell Integration and RCON"
    Counter-Strike 2 runs as a persistent Windows process (`cs2.exe`). RSM uses a **PowerShell Bridge** to launch and track it, and **Source RCON** for commands, player count and shutdown.

The dedicated server comes with the game files (Steam app 730), so the download is large, about 72 GB in testing.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

1.  **Set an RCON password** in `game\csgo\cfg\server.cfg`:
    ```
    hostname "My Server"
    rcon_password "choose-a-password"
    ```
2.  **Public servers need a token.** To appear to players outside your network, create a [Steam game server account](https://steamcommunity.com/dev/managegameservers) token and add `+sv_setsteamaccount YourToken` to the Arguments. Keep the token private.
3.  **Firewall:** open **UDP 27015** for players. Leave TCP 27015 (RCON) closed: RSM reaches it on this computer.

---

## ⚙️ Startup Arguments {: .rsm-header }

| Flag | Function |
| :--- | :--- |
| `-dedicated` | Runs as a server without the game window. |
| `-console` | Opens the server console. |
| `-condebug` | Writes the console to `game\csgo\console.log`, which RSM displays. |
| `-usercon` | Enables RCON. |
| `+ip 0.0.0.0` | Lets RSM reach RCON on this computer. |
| `-port 27015` | Game and RCON port. |
| `-maxplayers 10` | Player limit. |
| `+game_type 0 +game_mode 1` | Competitive rules. |
| `+map de_dust2` | Starting map. |

---

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **Counter-Strike 2** card.
2.  **Fill Fields:** Paste your `game\bin\win64\cs2.exe` path. RSM reads the RCON password from `server.cfg`.
3.  **Save & Start:** **Stop** sends `quit` over RCON.

**Commands:** `status` (List Players button), `say <message>`, `changelevel <map>`.

---

## 🔍 Troubleshooting {: .rsm-header }

* **Commands fail or player count stays blank:** check that `rcon_password` in `server.cfg` matches RSM, and that the Arguments include `-usercon` and `+ip 0.0.0.0`.
* **Friends cannot find the server:** check the token in step 2 and the UDP 27015 firewall rule.
