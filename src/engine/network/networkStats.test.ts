import {describe, expect, test} from "../testing/harness";
import {ByteRateWindow, NETWORK_STATS_WINDOW_MS} from "./byteRateWindow";
import {formatNetworkStats, NetworkStats} from "./networkStats";

const TICK_MS = 50;
const BYTES_PER_TICK = 100;
const TICKS_PER_WINDOW = NETWORK_STATS_WINDOW_MS / TICK_MS;
const MANY_UPDATES = 1000;
const ONE_BYTE_PER_UPDATE = 1;
const UPDATE_MS = 1;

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

    const traffic = {roundTripMs: 47.6, bytesReceivedPerSecond: 53350, bytesSentPerSecond: 410, lastSnapshotBytes: 2662, ghostCount: 1484};
    const lines: readonly {readonly when: string, readonly stats: Partial<NetworkStats>, readonly line: string}[] = [
        {when: "nothing arrived yet", stats: {}, line: "RTT - ms  in 0.0 KB/s  out 0.0 KB/s  snapshot 0.0 KB  ghosts 0"},
        {when: "ghosts arrive, in KB of 1024 bytes", stats: traffic, line: "RTT 48 ms  in 52.1 KB/s  out 0.4 KB/s  snapshot 2.6 KB  ghosts 1484"},
        {when: "ghosts were deferred", stats: {deferredGhostCount: 37}, line: "ghosts 0  deferred 37"},
        {when: "inputs arrived in time", stats: {inputMarginTicks: 2.25}, line: "ghosts 0  input margin 2.3 ticks"},
        {when: "inputs arrived late or early", stats: {inputMarginTicks: 2.25, lateInputCount: 3, earlyInputCount: 1}, line: "input margin 2.3 ticks  late inputs 3  early inputs 1"},
        {when: "ticks were re-simulated without a misprediction", stats: {resimulatedTickCount: 27}, line: "ghosts 0  resimulated ticks 27"},
        {
            when: "predictions missed", stats: {mispredictionCount: 2, resimulatedTickCount: 27, predictedSpawnMissCount: 4},
            line: "ghosts 0  mispredictions 2  resimulated ticks 27  predicted spawn misses 4",
        },
    ];
    for (const {when, stats, line} of lines) {
        test(`the stats line when ${when}`, () => expect(formatNetworkStats(Object.assign(new NetworkStats(), stats)).endsWith(line)).toBe(true));
    }
});
