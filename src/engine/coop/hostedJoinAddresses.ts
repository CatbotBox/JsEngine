import type {World} from "../core/world";
import {LocalGameServer, LocalGameServerState} from "../network/localGameServer";
import {formatHudText} from "../ui/text/hudText";
import {isHostingCoop} from "./coopSession";
import {coopSettingsOf} from "./coopSettings";

const NONE_HOSTED: readonly string[] = [];
const NO_ADDRESSES = 0;

export function hostedJoinAddressesOf(world: World): readonly string[] {
    const local = world.resources.tryGet(LocalGameServer);
    if (local?.state !== LocalGameServerState.Running || !isHostingCoop(world)) return NONE_HOSTED;
    const {lanAddresses, port} = local;
    return lanAddresses.length === NO_ADDRESSES ? [formatHudText(coopSettingsOf(world).noLanAddress, {port})] : lanAddresses.map(address => `${address}:${port}`);
}
