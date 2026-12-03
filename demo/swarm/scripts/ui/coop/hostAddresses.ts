import type {World} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState} from "@jsengine/engine/network";
import {formatHudText} from "@jsengine/engine/ui";
import type {CoopMenuConfig} from "../../../generated/config";

const NO_TEXT = "";

function runningServerOf(world: World): LocalGameServer | undefined {
    const local = world.resources.tryGet(LocalGameServer);
    return local?.state === LocalGameServerState.Running ? local : undefined;
}

function joinAddressesOf(local: LocalGameServer, menu: CoopMenuConfig): string[] {
    return local.lanAddresses.slice(0, menu.lanAddressesShown).map(address => `${address}:${local.port}`);
}

export function hostingHudTextOf(world: World, menu: CoopMenuConfig): string {
    const local = runningServerOf(world);
    if (local === undefined) return NO_TEXT;
    const addresses = joinAddressesOf(local, menu);
    const shown = addresses.length === 0 ? formatHudText(menu.noLanAddress, {port: local.port}) : addresses.join(menu.addressSeparator);
    return formatHudText(menu.hostHudFormat, {addresses: shown});
}

export function hostingNoteOf(world: World, menu: CoopMenuConfig): string | undefined {
    const local = runningServerOf(world);
    if (local === undefined) return undefined;
    const address = joinAddressesOf(local, menu)[0] ?? formatHudText(menu.noLanAddress, {port: local.port});
    return formatHudText(menu.hostPauseNoteFormat, {address});
}
