# :material-zombie: 7 Days to Die {: .rsm-header }

!!! abstract "Direct Console Integration"
    The 7 Days to Die dedicated server does not read commands from its own console. RSM runs it as a **POWERSHELL_BRIDGE** server: output comes from the log file (`output_log.txt`), and commands and Quick Actions go over the game's telnet console (port 8081 by default). Keep `TelnetEnabled` set to `true` in `serverconfig.xml`.

!!! abstract "Player count via telnet"
    RSM sends `listplayers` over telnet and reads the "Total of N in the game" line. Enter the telnet port and password from `serverconfig.xml` in the server settings.

---

## ⚠️ Pre-Configuration Steps {: .rsm-header }

1.  **Telnet:** Keep `TelnetEnabled` set to `true` in `serverconfig.xml` (`TelnetPort` default `8081`). RSM sends every command through it. With `TelnetPassword` left empty the game only accepts connections from the same PC; set one only if something on another machine needs it.
2.  **File Location:** Locate these paths before starting the RSM Wizard:
    1.  __Server EXE:__ Usually located at `...\7DaysToDieServer.exe`, directly in the install root.
    2.  __Working Directory:__ The install root containing `7DaysToDieServer.exe`.
    3.  __Config File:__ `serverconfig.xml`, directly in the install root.
    4.  __Telnet Port/Password:__ Default port `8081`, set in `serverconfig.xml`.

---

## ⚙️ Startup Arguments {: .rsm-header }

| Flag | Function |
| :--- | :--- |
| `-configfile="serverconfig.xml"` | Points at your config file. |
| `-logfile "output_log.txt"` | **Required.** RSM shows this file in the Console tab. |
| `-quit -batchmode -nographics -dedicated` | Standard headless dedicated-server flags. |

RSM's config editor can parse an existing `serverconfig.xml` and auto-fill the Telnet port/password when adding an existing install.

---

## 🚀 Adding to RSM {: .rsm-header }

1.  **Open Manager:** Click **Add Server** and select the **7 Days to Die** card.
2.  **Fill Fields:** Paste your `7DaysToDieServer.exe` path. RSM will attempt to auto-fill the Working Directory for you.
3.  **Save & Start:** Once saved, hit **Start**.

---

## 🔍 Troubleshooting {: .rsm-header }

* **Console is empty:** Confirm `-logfile` is in your Arguments and that the **Log Path** field points to the same file.
* **Server quits shortly after starting with `Failed initializing cross platform user: NoLoginTicket`:** Epic's online service refused this PC's sign-in. Turning crossplay off gets the server running: in `platform.cfg`, next to the server EXE, change `crossplatform=EOS` to `crossplatform=`. Console and Epic players cannot join while it is off, and Steam updates may restore the line.
* **Player count never updates:** RSM's parser looks for a line containing "in the game" in the console output -- confirm `listplayers` is producing normal output (check the Console tab after a manual "List Players" Quick Action) and that nothing is suppressing console output for this server.
* **Save/shutdown seems to hang:** 7 Days to Die can take a while to write its save on a large map -- give it time before assuming it's frozen.

---

<p align="center">
  <i><b>Note:</b> If you need Telnet-based remote access from outside RSM (e.g. a Discord bot), the port/password RSM stores are ready to use with any Telnet-speaking tool.</i>
</p>
