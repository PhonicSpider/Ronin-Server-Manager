# material-paw: Ark: Survival {: .rsm-header }

!!! abstract "RCON & PowerShell Integration"
    Ark: Survival Evolved runs as a persistent Windows process. Because it does not stream its console output to a standard window, RSM utilizes a **PowerShell Bridge** to tail the latest log files and uses the **RCON Protocol** to send administrative commands like kicks, bans, and broadcasts.

!!! note "Running Ark: Survival Ascended instead?"
    Ascended is a separate Steam app with a different executable (`ArkAscendedServer.exe`) and map naming (`TheIsland_WP`). This page's paths and defaults are specific to the original Evolved server -- see the [Ark: Survival Ascended guide](ark-survival-ascended.md) instead.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

Ark requires specific launch flags to be active before RSM can communicate with it via RCON.

1.  **RCON Activation:** You must ensure `-RCONEnabled` is in your startup arguments when entering the server into the RSM (*Shown Below**). Without this, the Console tab in RSM will be "Read-Only."
2.  **Firewall Rules:** RSM connects to the RCON port (Default: `27020`) on this machine only, so it does not need a firewall rule. Leave it closed to the network.
3.  **Log Generation:** By default, Ark might not save logs to the disk. Ensure `-servergamelog` is added to your arguments so RSM has a file to "tail". You will also have to run the server at least once outside of the RSM to ensure it creates the save folder where the logs are stored
4.  **File Location:** Locate these paths before starting the RSM Wizard:
    1.  __Server EXE:__ Usually located at `...\ShooterGame\Binaries\Win64\ShooterGameServer.exe`
    2.  __Working Directory:__ The `Win64` folder containing the executable.
    3.  __Log File:__ Usually located at `...\ShooterGame\Saved\Logs\ShooterGame.log`. (the folder appears after running the server once by itself)
    4.  __RCON Port:__ Default is `27020`, set by using `-RCONPort=27020` in the custom arguments field.
    5.  __Admin Password:__ The password set via `-ServerAdminPassword`.

---

## 📂 Required Pathing {: .rsm-header }

While setting your servers settings (*before adding to RSM*) and doing your initial run of the server, be sure to remember or copy where these folder and files are so you have them ready when adding the server to RSM.

The most common locations are shown below, but they may differ based on your installation method (Steam, Epic, etc.) and custom configurations.

<div class="grid cards" markdown>

-   :material-file-code-outline: __Executable Path__

    ---

    Points to the binary.
    `...\Win64\ShooterGameServer.exe`

    ![Adding Ark Server - glow](../assets/images/ark-steps/ark-files-needed-exe.png)

-   :material-folder-home-outline: __Working Directory__

    ---

    **Critical.** Must be the `Win64` folder so the server can find its sibling `.dll` files.

    ![Adding Working Dir - glow](../assets/images/ark-steps/ark-files-needed-working.png)

-   :material-text-search: __Log Path__

    ---

    Point this at `ShooterGame.log` inside the `Logs` folder. ARK writes other logs into the same folder, and pointing RSM at the folder makes the console jump between them.

    ![Adding Log Folder - glow](../assets/images/ark-steps/ark-files-needed-logs.png)

-   :material-router-wireless: __RCON Port__

    ---

    **Required for Commands.** Match this to your `-RCONPort=` argument. This allows the RSM console to send commands.

    ![Adding RCON Port - glow](../assets/images/ark-steps/ark-files-needed-port.png)

-   :material-key-chain: __Admin Password__

    ---

    **Required for Commands.** This must match your `-ServerAdminPassword=` that you put into the custom arguments. RSM uses this to authenticate RCON sessions.

    ![Adding Admin Pass - glow](../assets/images/ark-steps/ark-files-needed-portpass.png)

---

</div>

---

!!! abstract "More Custom Arguments"
    <div align="center" markdown>
    For a full list of custom arguments, click the button below:

    [![Ark Wiki Link](../../assets/images/ark-steps/arksLogo.png){: style="width: 75px;"}](https://ark.fandom.com/wiki/Server_configuration){:target="_blank" .md-button}
    </div>

---

## ⚙️ Startup Arguments {: .rsm-header }

When using the Ark preset in RSM, your **Arguments** field should look similar to this to ensure compatibility:

| Flag | Function |
| :--- | :--- |
| `TheIsland?listen` | Sets the map and starts the listener. |
| `-servergamelog` | **Required.** Forces Ark to write console output to the log files RSM reads. |
| `-forcelogflush` | **Required for the console.** Without it Ark holds its log in memory and writes it out late, often only when the server closes, so the RSM console stays blank. |
| `-RCONEnabled` | **Required.** Opens the RCON communication channel. |
| `-RCONPort=27020` | Defines the port RSM uses to send commands. |
| `-ServerAdminPassword=...` | Sets the credentials for RSM to log in. |

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **Ark: Survival** card.
<div class="rsm-screenshot" markdown>
![Adding Ark Server](../assets/images/ark-steps/adding-ark-server-step-1.png)
<i>Figure 1: Selecting Ark in the Registry</i>
</div>

2.  **Fill Fields:** Paste your `ShooterGameServer.exe` path. RSM will attempt to auto-fill the Working Directory for you.
3.  **Verify RCON:** Double-check that your `RCON Port` in RSM matches the one in your arguments string.
4.  **Save & Start:** Once saved, hit **Start**. 
    * *Note: the first start builds the world and can take several minutes, longer on a mechanical hard drive. Commands work once the console shows that the server has successfully started.*

---

## 🔍 Troubleshooting {: .rsm-header }

* **Console is empty:** Ensure `-log` (or `-servergamelog`) and `-forcelogflush` are in your arguments. Check that the `Log Path` in RSM points to `ShooterGame\Saved\Logs\ShooterGame.log`.
* **Commands don't work:** Verify the `Admin Password` matches your `-ServerAdminPassword`. Ensure the RCON port isn't being blocked by an Antivirus or Firewall.
* **Server crashes on Start:** Ensure the `Working Directory` is set to the `Win64` folder, not the base `Ark` folder. The executable needs to be "inside" its library environment to run.

---

<p align="center">
  <i><b>Note:</b> Ark logs are "buffered" by the game engine. There may be a 2-5 second delay between an in-game action and it appearing in the RSM console.</i>
</p>