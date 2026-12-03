import {World} from "../../engine/core";
import {LocalGameServer} from "../../engine/network";
import type {LocalGameServerLauncher} from "../../engine/network";
import {hasFeature} from "../../engine/platform";
import {startGameServer} from "./gameServer";
import type {GameServerStart} from "./gameServer";

export interface LocalGameServerOptions {
    readonly defaultPort: number;
    readonly lanAddresses: () => readonly string[];
}

const NEEDS_BUN = "hosting a game needs the bun runtime, and this game runs under node";

export function installLocalGameServer(world: World, options: LocalGameServerOptions, start: GameServerStart): LocalGameServer {
    const platform = world.platform;
    const launcher: LocalGameServerLauncher = {
        unavailableReason: hasFeature("bun") ? undefined : NEEDS_BUN,
        launch: port => startGameServer(new World({platform}), port, start),
        lanAddresses: options.lanAddresses,
    };
    return world.resources.insert(new LocalGameServer(launcher, options.defaultPort));
}
