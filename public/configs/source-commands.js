// Console commands every Source engine dedicated server takes over RCON.
export const SOURCE_COMMANDS = [
    { label: 'Server Status', command: 'status' },
    { label: 'Send Message', command: 'say <message>' },
    { label: 'Change Map', command: 'changelevel <map>' },
    { label: 'List Maps', command: 'maps *' },
    { label: 'Restart Match', command: 'mp_restartgame 1' },
    { label: 'Kick Player', command: 'kick <player>' },
    { label: 'Kick By Number', command: 'kickid <userid>' },
    { label: 'Ban Player', command: 'banid 0 <userid> kick', confirm: true },
    { label: 'Lift Ban', command: 'removeid <steamid>' },
    { label: 'Save Ban List', command: 'writeid' },
    { label: 'Quit Server', command: 'quit', confirm: true },
];
