import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";

export const DEFAULT_SNAPSHOTS_PER_SECOND = 20;
export const DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS = 2;
export const DEFAULT_POSITION_QUANTIZE_STEP = 0;
export const DEFAULT_RELEVANCY_RADIUS_UNITS = 0;
export const NO_SNAPSHOT_BUDGET_BYTES = 0;

export interface SnapshotBandwidthSettings {
    readonly relevancyRadiusUnits: number;
    readonly snapshotBudgetBytes: number;
}

export const DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS: SnapshotBandwidthSettings = {
    relevancyRadiusUnits: DEFAULT_RELEVANCY_RADIUS_UNITS,
    snapshotBudgetBytes: NO_SNAPSHOT_BUDGET_BYTES,
};

export class NetworkSettings extends Resource implements SnapshotBandwidthSettings {
    public maxMessageBytes: Int = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    public pingIntervalMs = DEFAULT_NETWORK_LINK_SETTINGS.pingIntervalMs;
    public timeoutMs = DEFAULT_NETWORK_LINK_SETTINGS.timeoutMs;
    public snapshotsPerSecond: Int = DEFAULT_SNAPSHOTS_PER_SECOND;
    public interpolationDelaySnapshots = DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS;
    public positionQuantizeStep = DEFAULT_POSITION_QUANTIZE_STEP;
    public relevancyRadiusUnits = DEFAULT_RELEVANCY_RADIUS_UNITS;
    public snapshotBudgetBytes: Int = NO_SNAPSHOT_BUDGET_BYTES;

    public linkSettings(): NetworkLinkSettings {
        return {maxMessageBytes: this.maxMessageBytes, pingIntervalMs: this.pingIntervalMs, timeoutMs: this.timeoutMs};
    }
}

export function networkLinkSettingsOf(world: World): NetworkLinkSettings {
    return world.resources.tryGet(NetworkSettings)?.linkSettings() ?? DEFAULT_NETWORK_LINK_SETTINGS;
}

export function positionQuantizeStepOf(settings: NetworkSettings | undefined): number {
    return settings?.positionQuantizeStep ?? DEFAULT_POSITION_QUANTIZE_STEP;
}
