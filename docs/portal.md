# Control from the web (Ronin Citadel)

!!! warning "Two versions"
    Most of this page describes the next version, which is not released yet. With the current download, **1.10.0**, follow [Connect version 1.10.0](#connect-version-1100-the-current-download) at the bottom.

    1.10.0 can list, start, stop and restart servers, show CPU and RAM, run the console and manage firewall rules. It does **not** hide passwords in console text, so only give the admin role to people you trust with them.

Ronin Citadel is a website that shows your servers and lets you start, stop and watch them from a phone or another computer. It is still being tested. RSM works fully without it.

![The portal settings in Server Manager](assets/images/app/portal.png){ width="620" }

## Connect in three steps

1. **In the portal**, open your machine, click **Setup**, give the token a name (for example *Home PC*) and click **Generate token**. Click **Copy connection code**. You need to be the owner of the organisation to do this.
2. **In Server Manager**, open **App Settings** and find **Ronin Citadel Portal**. Paste into **Connection code** and click **Connect**.
3. RSM asks **Connect to ronincitadel.com?** Click **Connect**.

The line above the box then says **Connected to** your organisation and machine. You do not need to open any ports on your router: RSM connects outward to the portal.

!!! danger "Treat the connection code like a password"
    Anyone who has it can pretend to be your PC. It is shown only once. Never paste a code that someone else sends you: their website would be able to control your servers.

## What the status line means

| It says | What to do |
| :--- | :--- |
| **Connected to ...** | Nothing. It works |
| **Connecting…** | Wait a few seconds |
| **Cannot reach the portal. Trying again.** | Check your internet connection. RSM keeps trying |
| **The portal refused this code.** | The token was removed or replaced. Make a new code |
| **The portal does not know this organisation or machine.** | The machine was renamed or removed in the portal. Make a new code |
| **Another Server Manager is using this machine.** | Two PCs have the same code. Give each PC its own machine in the portal |
| **That is not a complete connection code.** | Some of it was missed when copying. Copy it again |

## Disconnect

Click **Disconnect** to stop the link. Your settings are kept, so **Connect** brings it back without a new code.

## Advanced

**Advanced** holds the same details one by one, for older setups or a portal that does not offer a code yet. A saved token is never shown again. If you change an address there, type the token again.

## What the portal can do

- **Overview:** the whole PC's CPU, memory, network and drives, a tile for each server, backups, and recent errors and warnings.
- **A page for each server:** CPU, RAM, players and how long it has been online.
- **Controls:** Start, Restart, Stop, Force kill, Back up, and **Restart if it crashes**.
- **Console:** watch it live, send commands, or pick one from **Quick actions**.
- **Details:** backup and daily restart settings, the ports players use, the world name and the player limit. The portal can only read these. A dash means RSM could not find it for that game.
- **Firewall:** view and change the Windows Firewall rules RSM looks after.

On a phone, a server page splits into **Stats** and **Details** tabs.

Passwords that RSM knows are hidden from console text before it leaves your PC.

An older Server Manager does not send everything, so some figures show a dash and some controls are hidden.

## Who can do what

| Role in your organisation | Can do |
| :--- | :--- |
| **Moderator** | Look only: servers, players and machine figures |
| **Admin** | Also start, stop, restart, force kill, back up, auto-restart, console and commands, and firewall |
| **Owner** | Everything, including adding machines and **Setup** |

## Connect version 1.10.0 (the current download)

1. **In the portal**, click **+ Add machine** and give your PC a name.
2. Open the machine, click **Setup**, type a name for the token (for example *Home PC*) and click **Generate token**.
3. Under the connection code, open **No box for a connection code in Server Manager? Enter these by hand**. Keep this window open: the token is shown only once.
4. **In Server Manager**, open **App Settings** and find **Ronin Citadel Portal**. Copy each value across:

    | In the portal | In Server Manager |
    | :--- | :--- |
    | Portal address | Portal URL |
    | Token | Agent token |
    | Organization | Org slug |
    | Machine | Machine slug |

5. Click **Save**, then tick **Enable Citadel Connection**.

The status line changes to **Connected**. You do not need to open any ports on your router: Server Manager connects outward to the portal.

!!! danger "Treat the token like a password"
    Anyone who has it can pretend to be your PC. Never enter a portal address or token that someone else sends you: their website would be able to control your servers.
