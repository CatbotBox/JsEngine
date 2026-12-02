import {Resource} from "../core/resource";
import {ByteRateWindow} from "./byteRateWindow";
import {BYTES_PER_KB} from "../math/units";

const NO_BYTES = 0;
const NO_CONNECTIONS = 0;
const KB_DECIMALS = 1;
const UNKNOWN_ROUND_TRIP_TEXT = "-";
const NO_DEFERRED_GHOSTS = 0;
const NO_TEXT = "";
const NO_INPUTS = 0;
const MARGIN_DECIMALS = 1;
const NO_MISPREDICTIONS = 0;
const NO_RESIMULATED_TICKS = 0;
const NO_PREDICTED_SPAWN_MISSES = 0;

export class NetworkStats extends Resource {
    public roundTripMs = Number.NaN;
    public bytesSentPerSecond = NO_BYTES;
    public bytesReceivedPerSecond = NO_BYTES;
    public lastSnapshotBytes = NO_BYTES;
    public ghostCount = 0;
    public deferredGhostCount = NO_DEFERRED_GHOSTS;
    public connectionCount = NO_CONNECTIONS;
    public inputMarginTicks = Number.NaN;
    public lateInputCount = NO_INPUTS;
    public earlyInputCount = NO_INPUTS;
    public mispredictionCount = NO_MISPREDICTIONS;
    public resimulatedTickCount = NO_RESIMULATED_TICKS;
    public predictedSpawnMissCount = NO_PREDICTED_SPAWN_MISSES;
    private readonly sent = new ByteRateWindow();
    private readonly received = new ByteRateWindow();

    public recordTraffic(nowMs: number, totalSentBytes: number, totalReceivedBytes: number): void {
        this.bytesSentPerSecond = this.sent.record(nowMs, totalSentBytes);
        this.bytesReceivedPerSecond = this.received.record(nowMs, totalReceivedBytes);
    }
}

function kilobytesText(bytes: number): string {
    return (bytes / BYTES_PER_KB).toFixed(KB_DECIMALS);
}

function roundTripText(roundTripMs: number): string {
    return Number.isFinite(roundTripMs) ? String(Math.round(roundTripMs)) : UNKNOWN_ROUND_TRIP_TEXT;
}

function deferredText(deferredGhostCount: number): string {
    return deferredGhostCount === NO_DEFERRED_GHOSTS ? NO_TEXT : `  deferred ${deferredGhostCount}`;
}

function inputText(stats: NetworkStats): string {
    const margin = Number.isNaN(stats.inputMarginTicks) ? NO_TEXT : `  input margin ${stats.inputMarginTicks.toFixed(MARGIN_DECIMALS)} ticks`;
    const late = stats.lateInputCount === NO_INPUTS ? NO_TEXT : `  late inputs ${stats.lateInputCount}`;
    const early = stats.earlyInputCount === NO_INPUTS ? NO_TEXT : `  early inputs ${stats.earlyInputCount}`;
    return margin + late + early;
}

function predictionText(stats: NetworkStats): string {
    const mispredictions = stats.mispredictionCount === NO_MISPREDICTIONS ? NO_TEXT : `  mispredictions ${stats.mispredictionCount}`;
    const resimulated = stats.resimulatedTickCount === NO_RESIMULATED_TICKS ? NO_TEXT : `  resimulated ticks ${stats.resimulatedTickCount}`;
    const spawnMisses = stats.predictedSpawnMissCount === NO_PREDICTED_SPAWN_MISSES ? NO_TEXT : `  predicted spawn misses ${stats.predictedSpawnMissCount}`;
    return mispredictions + resimulated + spawnMisses;
}

export function formatNetworkStats(stats: NetworkStats): string {
    return `RTT ${roundTripText(stats.roundTripMs)} ms  in ${kilobytesText(stats.bytesReceivedPerSecond)} KB/s  out ${kilobytesText(stats.bytesSentPerSecond)} KB/s  `
        + `snapshot ${kilobytesText(stats.lastSnapshotBytes)} KB  ghosts ${stats.ghostCount}${deferredText(stats.deferredGhostCount)}${inputText(stats)}${predictionText(stats)}`;
}
