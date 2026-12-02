import {describe, expect, test} from "../../engine/testing/harness";
import {formatNetworkStats, NetworkStats} from "../../engine/network/networkStats";
import type {EditorNetworkStats} from "../editorProtocol";
import {networkSessionLine, networkStatsOf} from "./networkSessionsView";

const CLIENT_STATS: EditorNetworkStats = {
    roundTripMs: 84.4, bytesSentPerSecond: 1536, bytesReceivedPerSecond: 4096, lastSnapshotBytes: 2200, ghostCount: 140, deferredGhostCount: 3,
    connectionCount: 1, inputMarginTicks: 1.75, lateInputCount: 2, earlyInputCount: 1, mispredictionCount: 4, resimulatedTickCount: 11, predictedSpawnMissCount: 1,
};
const SERVER_STATS: EditorNetworkStats = {...CLIENT_STATS, roundTripMs: Number.NaN, connectionCount: 2};
const SEPARATOR = "  ";

function expectedText(...parts: string[]): string {
    return parts.join(SEPARATOR);
}

describe("network panel lines", () => {
    test("the plain stats the worker sends format like the resource they were copied from", () => {
        const resource = new NetworkStats();
        Object.assign(resource, CLIENT_STATS);
        expect(formatNetworkStats(networkStatsOf(CLIENT_STATS))).toBe(formatNetworkStats(resource));
    });

    test("the server line counts its clients, a client line says whether it joined, and a client still starting says so", () => {
        expect(networkSessionLine({label: "Server", role: "server"}, SERVER_STATS)).toEqual({
            role: "server", connected: true, text: expectedText("Server", "2 clients", formatNetworkStats(networkStatsOf(SERVER_STATS))),
        });
        expect(networkSessionLine({label: "Server", role: "server"}, {...SERVER_STATS, connectionCount: 1}).text.startsWith(expectedText("Server", "1 client", ""))).toBe(true);
        expect(networkSessionLine({label: "Client 1", role: "client"}, CLIENT_STATS)).toEqual({
            role: "client", connected: true, text: expectedText("Client 1", "connected", formatNetworkStats(networkStatsOf(CLIENT_STATS))),
        });
        expect(networkSessionLine({label: "Client 2", role: "client"}, {...CLIENT_STATS, connectionCount: 0})).toEqual({
            role: "client", connected: false, text: expectedText("Client 2", "not connected", formatNetworkStats(networkStatsOf({...CLIENT_STATS, connectionCount: 0}))),
        });
        expect(networkSessionLine({label: "Client 3", role: "client"}, null)).toEqual({role: "client", connected: false, text: expectedText("Client 3", "starting…")});
    });
});
