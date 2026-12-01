import {describe, expect, test} from "../testing/harness";
import {ByteRateWindow, NETWORK_STATS_WINDOW_MS} from "./byteRateWindow";
import {formatNetworkStats, NetworkStats} from "./networkStats";

const TICK_MS = 50;
const BYTES_PER_TICK = 100;
const TICKS_PER_WINDOW = NETWORK_STATS_WINDOW_MS / TICK_MS;
const MANY_UPDATES = 1000;
const ONE_BYTE_PER_UPDATE = 1;
const UPDATE_MS = 1;
const ROUND_TRIP_MS = 47.6;
const RECEIVED_BYTES_PER_SECOND = 53350;
const SENT_BYTES_PER_SECOND = 410;
const SNAPSHOT_BYTES = 2662;
const GHOSTS = 1484;
const DEFERRED_GHOSTS = 37;
const INPUT_MARGIN_TICKS = 2.25;
const LATE_INPUTS = 3;
const EARLY_INPUTS = 1;
const MISPREDICTIONS = 2;
const RESIMULATED_TICKS = 27;
const PREDICTED_SPAWN_MISSES = 4;

describe("NetworkStats", () => {
    test("a byte rate counts the bytes added within the last second, whatever the update rate", () => {
        const window = new ByteRateWindow();
        let total = 0;
        let rate = 0;
        for (let tick = 1; tick <= TICKS_PER_WINDOW; tick++) {
            total += BYTES_PER_TICK;
            rate = window.record(tick * TICK_MS, total);
        }
        expect(rate).toBe(TICKS_PER_WINDOW * BYTES_PER_TICK);
        rate = window.record((TICKS_PER_WINDOW + 1) * TICK_MS, total);
        expect(rate).toBe((TICKS_PER_WINDOW - 1) * BYTES_PER_TICK);
        rate = window.record((2 * TICKS_PER_WINDOW) * TICK_MS, total);
        expect(rate).toBe(0);
    });

    test("a byte rate keeps every update of a busy second, growing past its first capacity", () => {
        const window = new ByteRateWindow();
        let rate = 0;
        for (let update = 1; update <= MANY_UPDATES; update++) rate = window.record(update * UPDATE_MS, update * ONE_BYTE_PER_UPDATE);
        expect(rate).toBe(MANY_UPDATES * ONE_BYTE_PER_UPDATE);
    });

    test("a total that drops (a fresh counter) counts as new bytes", () => {
        const window = new ByteRateWindow();
        window.record(TICK_MS, BYTES_PER_TICK);
        expect(window.record(2 * TICK_MS, BYTES_PER_TICK / 2)).toBe(BYTES_PER_TICK + BYTES_PER_TICK / 2);
    });

    test("recordTraffic fills both directions", () => {
        const stats = new NetworkStats();
        stats.recordTraffic(TICK_MS, BYTES_PER_TICK, 2 * BYTES_PER_TICK);
        expect([stats.bytesSentPerSecond, stats.bytesReceivedPerSecond]).toEqual([BYTES_PER_TICK, 2 * BYTES_PER_TICK]);
    });

    test("formats one line with the round trip, KB/s in and out, the snapshot size in KB of 1024 bytes and the ghost count", () => {
        const stats = new NetworkStats();
        stats.roundTripMs = ROUND_TRIP_MS;
        stats.bytesReceivedPerSecond = RECEIVED_BYTES_PER_SECOND;
        stats.bytesSentPerSecond = SENT_BYTES_PER_SECOND;
        stats.lastSnapshotBytes = SNAPSHOT_BYTES;
        stats.ghostCount = GHOSTS;
        expect(formatNetworkStats(stats)).toBe("RTT 48 ms  in 52.1 KB/s  out 0.4 KB/s  snapshot 2.6 KB  ghosts 1484");
        expect(formatNetworkStats(new NetworkStats())).toBe("RTT - ms  in 0.0 KB/s  out 0.0 KB/s  snapshot 0.0 KB  ghosts 0");
    });

    test("the line names deferred ghosts only when the latest snapshot tick deferred some", () => {
        const stats = new NetworkStats();
        stats.ghostCount = GHOSTS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}`)).toBe(true);
        stats.deferredGhostCount = DEFERRED_GHOSTS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}  deferred ${DEFERRED_GHOSTS}`)).toBe(true);
    });

    test("the line adds the input margin once inputs have arrived, and late or early inputs only when there were some", () => {
        const stats = new NetworkStats();
        stats.ghostCount = GHOSTS;
        stats.inputMarginTicks = INPUT_MARGIN_TICKS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}  input margin 2.3 ticks`)).toBe(true);
        stats.lateInputCount = LATE_INPUTS;
        stats.earlyInputCount = EARLY_INPUTS;
        expect(formatNetworkStats(stats).endsWith(`input margin 2.3 ticks  late inputs ${LATE_INPUTS}  early inputs ${EARLY_INPUTS}`)).toBe(true);
    });

    test("the line names mispredictions, re-simulated ticks and predicted spawn misses only when there were some", () => {
        const stats = new NetworkStats();
        stats.ghostCount = GHOSTS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}`)).toBe(true);
        stats.resimulatedTickCount = RESIMULATED_TICKS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}  resimulated ticks ${RESIMULATED_TICKS}`)).toBe(true);
        stats.mispredictionCount = MISPREDICTIONS;
        expect(formatNetworkStats(stats).endsWith(`ghosts ${GHOSTS}  mispredictions ${MISPREDICTIONS}  resimulated ticks ${RESIMULATED_TICKS}`)).toBe(true);
        stats.predictedSpawnMissCount = PREDICTED_SPAWN_MISSES;
        expect(formatNetworkStats(stats).endsWith(`resimulated ticks ${RESIMULATED_TICKS}  predicted spawn misses ${PREDICTED_SPAWN_MISSES}`)).toBe(true);
    });
});
