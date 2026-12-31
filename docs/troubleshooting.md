# Troubleshooting

Find the line that matches what you see. Problems that belong to one game are at the bottom of that game's page in [Server guides](servers/index.md).

??? question "I click Launch Server and it goes offline again at once"
    1. Read the **Live Console** and the log on **Network Home**. The last lines usually say why.
    2. Check the settings your game's page lists. If you added the server yourself with the full settings screen, make sure passwords and settings files are in place.
    3. Open the server, go to **Settings**, and under **Launch settings** check that the program and folder still exist.
    4. Undo recent changes to the arguments. A missing quote mark is enough to stop a server.
    5. Run RSM as Administrator.

??? question "The console stays empty"
    Give the server a few minutes: large games write nothing while loading. If it stays empty, the log box in **Launch settings** (on the server's **Settings** tab) must point to the file the game writes, as described on your game's page. Palworld never shows console text.

??? question "Buttons and commands do nothing, or there is no player count"
    Wait until the server has finished loading. Then check that the port and password in **Launch settings** (on the server's **Settings** tab) are exactly the ones the server uses, and that you restarted the server after changing them. Some games have no commands at all: their page says so.

??? question "Edit Config shows an empty file or \"Could not read file\""
    Many games create their settings files the first time they run. Start the server, let it load fully, click **Shutdown**, then look again.

??? question "Friends cannot connect"
    1. Can you join from the same computer? If not, fix the server first.
    2. On the server's screen, click **Apply Rules** with RSM running as Administrator.
    3. Outside your home, forward the ports on your router. See [Letting friends connect](getting-started.md#letting-friends-connect).
    4. Some internet providers share one public address between many homes, which blocks incoming connections. Ask your provider if forwarding never works.

??? question "Two servers get in each other's way"
    Every server needs its own folder and its own ports. Some games share default ports, for example Space Engineers and Sons of the Forest both use `27016`.

    **Commands go to the wrong server, or one server has no player count:** two servers have the same RCON or API port. Only one of them can answer on it. Change one in the game's settings and in **Launch settings** (on the server's **Settings** tab), then restart that server. Launch Settings warns you about this.

??? question "A server is running but RSM shows it as Offline"
    Look at the log on **Network Home**. If RSM could not tell two identical programs apart, close those server programs and start the servers from RSM.

??? question "Shutdown seems stuck"
    A server may take a minute or two to save. If it never finishes, click **Force Kill**. Anything not yet saved is lost.

??? question "There is no ADMIN badge, or a firewall button fails"
    Close RSM completely (including the icon near the clock), right-click its shortcut and choose **Run as administrator**.

??? question "A download fails"
    Check your free disk space and internet connection, and use a new empty folder or server name. Some games cannot be downloaded without signing in to Steam: get the files yourself and use **Add Existing Files**.

## Reporting a problem

Open an issue on [GitHub](https://github.com/PhonicSpider/Ronin-Server-Manager/issues) with the game, your RSM version, what you clicked, and the last lines of the log on **Network Home**. **Remove passwords, tokens and your public address before you paste anything.**
