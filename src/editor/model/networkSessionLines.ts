import {formatNetworkStats, NetworkStats} from "../../engine/network/networkStats";
import type {EditorNetworkStats} from "../editorProtocol";
import type {EditorPlaySession, EditorPlaySessionRole} from "./editorSession";

export interface NetworkSessionLine {
    readonly role: EditorPlaySessionRole;
    readonly connected: boolean;
    readonly text: string;
}

export const NETWORK_STATS_POLL_INTERVAL_MS = 500;
export const NO_MULTIPLAYER_TEXT = "No multiplayer session runs. Set Clients on the Network tab of Project Settings, then press Play.";

const SERVER_ROLE: EditorPlaySessionRole = "server";
const STARTING_TEXT = "starting…";
const CONNECTED_TEXT = "connected";
const NOT_CONNECTED_TEXT = "not connected";
const NO_CONNECTIONS = 0;
const ONE_CONNECTION = 1;
const SEPARATOR = "  ";

export function networkStatsOf(plain: EditorNetworkStats): NetworkStats {
    const stats = new NetworkStats();
    stats.roundTripMs = plain.roundTripMs;
    stats.bytesSentPerSecond = plain.bytesSentPerSecond;
    stats.bytesReceivedPerSecond = plain.bytesReceivedPerSecond;
    stats.lastSnapshotBytes = plain.lastSnapshotBytes;
    stats.ghostCount = plain.ghostCount;
    stats.deferredGhostCount = plain.deferredGhostCount;
    stats.connectionCount = plain.connectionCount;
    stats.inputMarginTicks = plain.inputMarginTicks;
    stats.lateInputCount = plain.lateInputCount;
    stats.earlyInputCount = plain.earlyInputCount;
    stats.mispredictionCount = plain.mispredictionCount;
    stats.resimulatedTickCount = plain.resimulatedTickCount;
    stats.predictedSpawnMissCount = plain.predictedSpawnMissCount;
    return stats;
}

function connectionText(role: EditorPlaySessionRole, connectionCount: number): string {
    if (role !== SERVER_ROLE) return connectionCount > NO_CONNECTIONS ? CONNECTED_TEXT : NOT_CONNECTED_TEXT;
    return `${connectionCount} ${connectionCount === ONE_CONNECTION ? "client" : "clients"}`;
}

export function networkSessionLine(session: Pick<EditorPlaySession, "label" | "role">, stats: EditorNetworkStats | null): NetworkSessionLine {
    if (stats === null) return {role: session.role, connected: false, text: [session.label, STARTING_TEXT].join(SEPARATOR)};
    return {
        role: session.role,
        connected: stats.connectionCount > NO_CONNECTIONS,
        text: [session.label, connectionText(session.role, stats.connectionCount), formatNetworkStats(networkStatsOf(stats))].join(SEPARATOR),
    };
}
