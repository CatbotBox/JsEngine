import type {World} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState} from "@jsengine/engine/network";
import {formatHudText} from "@jsengine/engine/ui";
import type {CoopMenuConfig} from "../../../generated/config";
import {isHosting} from "./coopSession";

const FIRST_ADDRESS = 0;

function runningServerOf(world: World): LocalGameServer | undefined {
    const local = world.resources.tryGet(LocalGameServer);
    return local?.state === LocalGameServerState.Running && isHosting(world) ? local : undefined;
}

export function hostedJoinAddressOf(world: World, menu: CoopMenuConfig): string | undefined {
    const local = runningServerOf(world);
    if (local === undefined) return undefined;
    const address = local.lanAddresses[FIRST_ADDRESS];
    return address === undefined ? formatHudText(menu.noLanAddress, {port: local.port}) : `${address}:${local.port}`;
}
