# :material-wrench: Team Fortress 2 {: .rsm-header }

!!! abstract "PowerShell Integration and RCON"
    Team Fortress 2 runs as a persistent Windows process (`srcds.exe`). RSM uses a **PowerShell Bridge** to launch and track it, and **Source RCON** for commands, player count and shutdown.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

1.  **Set an RCON password** in `tf\cfg\server.cfg` (create the file if it is not there):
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
| `-console` | Runs with a console instead of the start-up window. |
| `-condebug` | Writes the console to `tf\console.log`, which RSM displays. |
| `-game tf` | Game to load. |
| `-usercon` | Enables RCON. |
| `-ip 0.0.0.0` | Without it the server can listen on one network adapter only, and RSM cannot reach RCON. |
| `-port 27015` | Game and RCON port. |
| `+maxplayers 24` | Player limit. |
| `+sv_pure 1` | Stops players using modified game files. |
| `+map ctf_2fort` | Starting map. |

More options: [Windows dedicated server](https://wiki.teamfortress.com/wiki/Windows_dedicated_server) on the Team Fortress Wiki.

---

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **Team Fortress 2** card.
2.  **Fill Fields:** Paste your `srcds.exe` path. RSM reads the RCON password from `server.cfg`.
3.  **Save & Start:** **Stop** sends `quit` over RCON.

**Commands:** `status` (List Players button), `say <message>`, `changelevel <map>`.

---

## 🔍 Troubleshooting {: .rsm-header }

* **Commands fail or player count stays blank:** check that `rcon_password` in `server.cfg` matches RSM, and that the Arguments include `-usercon` and `-ip 0.0.0.0`.
* **Server closes during a map change:** on one test PC, both `changelevel` and `map` closed the server, with the Steam app open or closed. The crash was inside `steamclient.dll` from that PC's Steam install. If you see it, choose the map with `+map` in the Arguments and restart the server.
* **Friends cannot find the server:** check the token in step 2 and the UDP 27015 firewall rule.
