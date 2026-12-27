import { sevenDaysToDie }       from './7-days-to-die.js';
import { abioticFactor }        from './abiotic-factor.js';
import { armaReforger }         from './arma-reforger.js';
import { icarus }               from './icarus.js';
import { squad }                from './squad.js';
import { tmodloader }           from './tmodloader.js';
import { arkSurvivalAscended }  from './ark-survival-ascended.js';
import { ark }                  from './ark-survival.js';
import { conanExiles }          from './conan-exiles.js';
import { coreKeeper }           from './core-keeper.js';
import { counterStrike2 }       from './counter-strike-2.js';
import { dontStarveTogether }   from './dont-starve-together.js';
import { enshrouded }           from './enshrouded.js';
import { garrysMod }            from './garrys-mod.js';
import { teamFortress2 }        from './team-fortress-2.js';
import { left4Dead2 }           from './left-4-dead-2.js';
import { minecraft }            from './minecraft.js';
import { palworld }             from './palworld.js';
import { projectZomboid }       from './project-zomboid.js';
import { rust }                 from './rust.js';
import { satisfactory }         from './satisfactory.js';
import { sonsOfTheForest }      from './sons-of-the-forest.js';
import { soulmask }             from './soulmask.js';
import { spaceEngineers }       from './space-engineers.js';
import { terraria }             from './terraria.js';
import { vRising }              from './v-rising.js';
import { unturned }             from './unturned.js';
import { valheim }              from './valheim.js';

// Registry order is alphabetical by meta.displayName -- both the Add Server
// type-picker grid (renderTypeCards in renderer.js) and the wizard's game
// list (forge:get-games in main.js) just iterate this object's key order
// with no separate sort, so ordering it here drives both UIs at once.
export const ServerTypeRegistry = {
    '7-days-to-die':         sevenDaysToDie,        // "7 Days to Die"
    'abiotic-factor':        abioticFactor,         // "Abiotic Factor"
    'ark-survival-ascended': arkSurvivalAscended,   // "ARK: Survival Ascended"
    'ark':                   ark,                   // "ARK: Survival Evolved"
    'arma-reforger':         armaReforger,          // "Arma Reforger"
    'conan-exiles':          conanExiles,           // "Conan Exiles"
    'core-keeper':           coreKeeper,            // "Core Keeper"
    'counter-strike-2':      counterStrike2,        // "Counter-Strike 2"
    'dont-starve-together':  dontStarveTogether,    // "Don't Starve Together"
    'enshrouded':            enshrouded,            // "Enshrouded"
    'garrys-mod':            garrysMod,             // "Garry's Mod"
    'icarus':                icarus,                // "Icarus"
    'left-4-dead-2':         left4Dead2,            // "Left 4 Dead 2"
    'minecraft':             minecraft,             // "Minecraft"
    'palworld':              palworld,              // "Palworld"
    'project-zomboid':       projectZomboid,        // "Project Zomboid"
    'rust':                  rust,                  // "Rust"
    'satisfactory':          satisfactory,          // "Satisfactory"
    'sons-of-the-forest':    sonsOfTheForest,       // "Sons of the Forest"
    'soulmask':              soulmask,              // "Soulmask"
    'space-engineers':       spaceEngineers,        // "Space Engineers"
    'squad':                 squad,                 // "Squad"
    'team-fortress-2':       teamFortress2,         // "Team Fortress 2"
    'terraria':              terraria,              // "Terraria"
    'tmodloader':            tmodloader,            // "tModLoader"
    'unturned':              unturned,              // "Unturned"
    'v-rising':              vRising,               // "V Rising"
    'valheim':               valheim,               // "Valheim"
};
