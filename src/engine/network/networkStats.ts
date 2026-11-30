import {Resource} from "../core/resource";

export const NETWORK_STATS_WINDOW_MS = 1000;

const MS_PER_SECOND = 1000;
const INITIAL_WINDOW_ENTRIES = 64;
const WINDOW_GROWTH_FACTOR = 2;
const NO_BYTES = 0;
const NO_CONNECTIONS = 0;
const BYTES_PER_KB = 1024;
const KB_DECIMALS = 1;
const UNKNOWN_ROUND_TRIP_TEXT = "-";
const NO_DEFERRED_GHOSTS = 0;
const NO_TEXT = "";

export class ByteRateWindow {
    private timesMs = new Float64Array(INITIAL_WINDOW_ENTRIES);
    private bytes = new Float64Array(INITIAL_WINDOW_ENTRIES);
    private first = 0;
    private count = 0;
    private bytesInWindow = NO_BYTES;
    private lastTotalBytes = NO_BYTES;

    public record(nowMs: number, totalBytes: number): number {
        const added = totalBytes >= this.lastTotalBytes ? totalBytes - this.lastTotalBytes : totalBytes;
        this.lastTotalBytes = totalBytes;
        if (added > NO_BYTES) this.push(nowMs, added);
        this.dropBefore(nowMs - NETWORK_STATS_WINDOW_MS);
        return this.bytesInWindow * MS_PER_SECOND / NETWORK_STATS_WINDOW_MS;
    }

    private push(nowMs: number, added: number): void {
        if (this.count === this.timesMs.length) this.grow();
        const index = (this.first + this.count) % this.timesMs.length;
        this.timesMs[index] = nowMs;
        this.bytes[index] = added;
        this.count++;
        this.bytesInWindow += added;
    }

    private dropBefore(oldestKeptMs: number): void {
        const capacity = this.timesMs.length;
        while (this.count > 0 && this.timesMs[this.first] <= oldestKeptMs) {
            this.bytesInWindow -= this.bytes[this.first];
            this.first = (this.first + 1) % capacity;
            this.count--;
        }
        if (this.count === 0) this.bytesInWindow = NO_BYTES;
    }

    private grow(): void {
        const capacity = this.timesMs.length, grownCapacity = capacity * WINDOW_GROWTH_FACTOR;
        const timesMs = new Float64Array(grownCapacity), bytes = new Float64Array(grownCapacity);
        for (let i = 0; i < this.count; i++) {
            const index = (this.first + i) % capacity;
            timesMs[i] = this.timesMs[index];
            bytes[i] = this.bytes[index];
        }
        this.timesMs = timesMs;
        this.bytes = bytes;
        this.first = 0;
    }
}

export class NetworkStats extends Resource {
    public roundTripMs = Number.NaN;
    public bytesSentPerSecond = NO_BYTES;
    public bytesReceivedPerSecond = NO_BYTES;
    public lastSnapshotBytes = NO_BYTES;
    public ghostCount = 0;
    public deferredGhostCount = NO_DEFERRED_GHOSTS;
    public connectionCount = NO_CONNECTIONS;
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

export function formatNetworkStats(stats: NetworkStats): string {
    return `RTT ${roundTripText(stats.roundTripMs)} ms  in ${kilobytesText(stats.bytesReceivedPerSecond)} KB/s  out ${kilobytesText(stats.bytesSentPerSecond)} KB/s  `
        + `snapshot ${kilobytesText(stats.lastSnapshotBytes)} KB  ghosts ${stats.ghostCount}${deferredText(stats.deferredGhostCount)}`;
}
