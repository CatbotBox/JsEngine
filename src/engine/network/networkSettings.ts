import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";

export const DEFAULT_SNAPSHOTS_PER_SECOND = 20;
export const DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS = 2;

export class NetworkSettings extends Resource {
    public maxMessageBytes: Int = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    public pingIntervalMs = DEFAULT_NETWORK_LINK_SETTINGS.pingIntervalMs;
    public timeoutMs = DEFAULT_NETWORK_LINK_SETTINGS.timeoutMs;
    public snapshotsPerSecond: Int = DEFAULT_SNAPSHOTS_PER_SECOND;
    public interpolationDelaySnapshots = DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS;

    public linkSettings(): NetworkLinkSettings {
        return {maxMessageBytes: this.maxMessageBytes, pingIntervalMs: this.pingIntervalMs, timeoutMs: this.timeoutMs};
    }
}

export function networkLinkSettingsOf(world: World): NetworkLinkSettings {
    return world.resources.tryGet(NetworkSettings)?.linkSettings() ?? DEFAULT_NETWORK_LINK_SETTINGS;
}
