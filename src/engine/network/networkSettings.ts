import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "./networkLink";
import type {NetworkLinkSettings} from "./networkLink";
import type {ServerConnectionLimits} from "./networkServer";
import {DEFAULT_CLIENT_RECEIVE_LIMITS} from "./receiveAllowance";
import type {ReceiveLimits} from "./receiveAllowance";

export const DEFAULT_SNAPSHOTS_PER_SECOND = 20;
export const DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS = 2;
export const DEFAULT_POSITION_QUANTIZE_STEP = 0;
export const DEFAULT_RELEVANCY_RADIUS_UNITS = 0;
export const NO_SNAPSHOT_BUDGET_BYTES = 0;
export const DEFAULT_CORRECTION_SMOOTHING_MS = 100;
export const DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS = 10;

export const DEFAULT_CONNECTION_LIMITS: ServerConnectionLimits = {
    maxConnections: 200,
    maxConnectionsPerAddress: 16,
    maxJoining: 256,
    joinTimeoutMs: 10_000,
};

export interface PredictionCorrectionSettings {
    readonly correctionSmoothingMs: number;
    readonly correctionSnapDistanceUnits: number;
}

export const DEFAULT_PREDICTION_CORRECTION_SETTINGS: PredictionCorrectionSettings = {
    correctionSmoothingMs: DEFAULT_CORRECTION_SMOOTHING_MS,
    correctionSnapDistanceUnits: DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS,
};

export interface SnapshotBandwidthSettings {
    readonly relevancyRadiusUnits: number;
    readonly snapshotBudgetBytes: number;
}

export const DEFAULT_SNAPSHOT_BANDWIDTH_SETTINGS: SnapshotBandwidthSettings = {
    relevancyRadiusUnits: DEFAULT_RELEVANCY_RADIUS_UNITS,
    snapshotBudgetBytes: NO_SNAPSHOT_BUDGET_BYTES,
};

export class NetworkSettings extends Resource implements SnapshotBandwidthSettings, PredictionCorrectionSettings {
    public maxMessageBytes: Int = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    public maxClientBytesPerSecond: Int = DEFAULT_CLIENT_RECEIVE_LIMITS.bytesPerSecond;
    public maxClientMessagesPerSecond: Int = DEFAULT_CLIENT_RECEIVE_LIMITS.messagesPerSecond;
    public maxConnections: Int = DEFAULT_CONNECTION_LIMITS.maxConnections;
    public maxConnectionsPerAddress: Int = DEFAULT_CONNECTION_LIMITS.maxConnectionsPerAddress;
    public maxJoining: Int = DEFAULT_CONNECTION_LIMITS.maxJoining;
    public joinTimeoutMs = DEFAULT_CONNECTION_LIMITS.joinTimeoutMs;
    public pingIntervalMs = DEFAULT_NETWORK_LINK_SETTINGS.pingIntervalMs;
    public timeoutMs = DEFAULT_NETWORK_LINK_SETTINGS.timeoutMs;
    public snapshotsPerSecond: Int = DEFAULT_SNAPSHOTS_PER_SECOND;
    public interpolationDelaySnapshots = DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS;
    public positionQuantizeStep = DEFAULT_POSITION_QUANTIZE_STEP;
    public relevancyRadiusUnits = DEFAULT_RELEVANCY_RADIUS_UNITS;
    public snapshotBudgetBytes: Int = NO_SNAPSHOT_BUDGET_BYTES;
    public correctionSmoothingMs = DEFAULT_CORRECTION_SMOOTHING_MS;
    public correctionSnapDistanceUnits = DEFAULT_CORRECTION_SNAP_DISTANCE_UNITS;

    public linkSettings(): NetworkLinkSettings {
        return {maxMessageBytes: this.maxMessageBytes, pingIntervalMs: this.pingIntervalMs, timeoutMs: this.timeoutMs};
    }

    public clientReceiveLimits(): ReceiveLimits {
        return {bytesPerSecond: this.maxClientBytesPerSecond, messagesPerSecond: this.maxClientMessagesPerSecond};
    }
}

export function networkLinkSettingsOf(world: World): NetworkLinkSettings {
    return world.resources.tryGet(NetworkSettings)?.linkSettings() ?? DEFAULT_NETWORK_LINK_SETTINGS;
}

export function clientReceiveLimitsOf(world: World): ReceiveLimits {
    return world.resources.tryGet(NetworkSettings)?.clientReceiveLimits() ?? DEFAULT_CLIENT_RECEIVE_LIMITS;
}

export function positionQuantizeStepOf(settings: NetworkSettings | undefined): number {
    return settings?.positionQuantizeStep ?? DEFAULT_POSITION_QUANTIZE_STEP;
}

export function predictionCorrectionSettingsOf(world: World): PredictionCorrectionSettings {
    return world.resources.tryGet(NetworkSettings) ?? DEFAULT_PREDICTION_CORRECTION_SETTINGS;
}
