# :material-brain: Project Zomboid {: .rsm-header }

!!! abstract "Direct Console + RCON"
    Project Zomboid is unusual: RSM launches it as a **DIRECT_CONSOLE** process (a real stdin pipe, same as Minecraft -- Quick Actions use this), but it *also* runs a genuine Source RCON server on its own port, independent of how it was launched. RSM's player-count feature uses RCON directly for a clean, reliable answer instead of trying to parse the direct console's text output.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

1.  **RCON:** Start the server once, stop it, then set `RCONPort` and `RCONPassword` in `%USERPROFILE%\Zomboid\Server\<servername>.ini`. There are no launch arguments for them.
2.  **Config Location:** All settings live in that `Zomboid\Server` folder in your Windows user profile, **not** inside the install folder, so RSM does not read them for you.
3.  **Why RSM starts Java directly:** The shipped `StartServer64.bat` only passes on the first two launch arguments, so the admin password would be lost and the server would wait for one.
4.  **File Location:** Locate these before starting the RSM Wizard:
    1.  __Java Runtime:__ `...\jre64\bin\java.exe` inside the install folder.
    2.  __Working Directory:__ The install root.
    3.  __RCON Port and Password:__ The values you put in the `.ini` file.

---

## ⚙️ Startup Arguments {: .rsm-header }

| Flag | Function |
| :--- | :--- |
| `-servername "pzserver"` | Server name / save folder identifier. |
| `-adminpassword "..."` | In-game admin password (separate from RCON). |
| `-port 16261` | Game connection port. |
| `-Xmx8g` | Memory limit for Java. Must come before `zombie.network.GameServer`. |

---

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **Project Zomboid** card.
2.  **Fill Fields:** Paste the path to `jre64\bin\java.exe` and set the Working Directory to the install root.
3.  **Set RCON Port/Password:** Enter the values from your server's `.ini` file.
4.  **Save & Start:** Once saved, hit **Start**.

---

## 🔍 Troubleshooting {: .rsm-header }

* **Player count stays blank:** Confirm the RCON Port/Password you entered in RSM exactly match `RCONPort`/`RCONPassword` in the server's `.ini` file, and that the server was restarted after you set them.
* **Console is empty:** Project Zomboid's direct console can take a while to populate on first boot (world loading) -- give it a minute.
* **Quick Actions do nothing:** These go through the direct console pipe, not RCON -- confirm the server has fully finished loading first.

---

<p align="center">
  <i><b>Note:</b> Project Zomboid's actual per-server settings (sandbox options, spawn rates, etc.) live in the user profile, not the install folder -- edit them via <code>%USERPROFILE%\Zomboid\Server\&lt;servername&gt;.ini</code> directly, not through RSM's config editor.</i>
</p>
