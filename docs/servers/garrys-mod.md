# :material-wrench: Garry's Mod {: .rsm-header }

!!! abstract "PowerShell Integration and RCON"
    Garry's Mod runs as a persistent Windows process (`srcds.exe`). RSM uses a **PowerShell Bridge** to launch and track it, and **Source RCON** for commands, player count and shutdown.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

1.  **Set an RCON password** in `garrysmod\cfg\server.cfg` (create the file if it is not there):
    ```
    hostname "My Server"
    rcon_password "choose-a-password"
    ```
2.  **Public servers need a token.** To appear to players outside your network, create a [Steam game server account](https://wiki.facepunch.com/gmod/Steam_Game_Server_Accounts) token and add `+sv_setsteamaccount YourToken` to the Arguments. Keep the token private.
3.  **Firewall:** open **UDP 27015** for players. Leave TCP 27015 (RCON) closed: RSM reaches it on this computer.

---

## ⚙️ Startup Arguments {: .rsm-header }

| Flag | Function |
| :--- | :--- |
| `-console` | Runs with a console instead of the start-up window. |
| `-condebug` | Writes the console to `garrysmod\console.log`, which RSM displays. |
| `-game garrysmod` | Game to load. |
| `-usercon` | Enables RCON. |
| `-ip 0.0.0.0` | Without it the server can listen on one network adapter only, and RSM cannot reach RCON. |
| `-port 27015` | Game and RCON port. |
| `+maxplayers 16` | Player limit. |
| `+gamemode sandbox` | Game mode. |
| `+map gm_construct` | Starting map. |

More options: [Downloading a Dedicated Server](https://wiki.facepunch.com/gmod/Downloading_a_Dedicated_Server) and [Command Line Parameters](https://wiki.facepunch.com/gmod/Command_Line_Parameters).

---

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **Garry's Mod** card.
2.  **Fill Fields:** Paste your `srcds.exe` path. RSM reads the RCON password from `server.cfg`.
3.  **Save & Start:** **Stop** sends `quit` over RCON.

**Commands:** `status` (List Players button), `say <message>`, `changelevel <map>`.

---

## 🔍 Troubleshooting {: .rsm-header }

* **Commands fail or player count stays blank:** check that `rcon_password` in `server.cfg` matches RSM, and that the Arguments include `-usercon` and `-ip 0.0.0.0`.
* **Friends cannot find the server:** check the token in step 2 and the UDP 27015 firewall rule.
