import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";

export class NetworkSettings extends Resource {
    public maxMessageBytes: Int = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    public pingIntervalMs = DEFAULT_NETWORK_LINK_SETTINGS.pingIntervalMs;
    public timeoutMs = DEFAULT_NETWORK_LINK_SETTINGS.timeoutMs;

    public linkSettings(): NetworkLinkSettings {
        return {maxMessageBytes: this.maxMessageBytes, pingIntervalMs: this.pingIntervalMs, timeoutMs: this.timeoutMs};
    }
}

export function networkLinkSettingsOf(world: World): NetworkLinkSettings {
    return world.resources.tryGet(NetworkSettings)?.linkSettings() ?? DEFAULT_NETWORK_LINK_SETTINGS;
}
