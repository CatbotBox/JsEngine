import {World} from "../../engine/core";
import {LocalGameServer} from "../../engine/network";
import type {LocalGameServerLauncher, ServedWorldStart} from "../../engine/network";
import {startGameServer} from "./gameServer";

export interface LocalGameServerOptions {
    readonly defaultPort: number;
    readonly lanAddresses: () => readonly string[];
}

export function installLocalGameServer(world: World, options: LocalGameServerOptions, start: ServedWorldStart): LocalGameServer {
    const platform = world.platform;
    const launcher: LocalGameServerLauncher = {
        unavailableReason: undefined,
        launch: port => startGameServer(new World({platform}), port, start),
        lanAddresses: options.lanAddresses,
    };
    return world.resources.insert(new LocalGameServer(launcher, options.defaultPort));
}
