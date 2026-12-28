import {describe, expect, test} from "../../engine/testing/harness";
import {HostedServerReach, isHostedGameServerReport, isHostedGameServerRequest, isHostedGameServerSignOfLife} from "./hostedGameServerMessages";

const START = {kind: "start", port: 7790, directory: "/game/web/tanks"};

describe("isHostedGameServerRequest", () => {
    test("takes a start for either reach, a stop and the question for a sign of life", () => {
        for (const reach of Object.values(HostedServerReach)) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, true]);
        for (const kind of ["stop", "signOfLife"]) expect([kind, isHostedGameServerRequest({kind})]).toEqual([kind, true]);
    });

    test("refuses a start that doesn't say who may reach the server", () => {
        for (const reach of [undefined, null, "", "everyone", "LocalNetwork", 0]) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, false]);
    });

    test("refuses a start without a usable port or folder", () => {
        const reach = HostedServerReach.ThisComputer;
        for (const wrong of [{port: 80}, {port: "7790"}, {directory: undefined}, {kind: "restart"}]) expect([wrong, isHostedGameServerRequest({...START, reach, ...wrong})]).toEqual([wrong, false]);
    });
});

describe("isHostedGameServerSignOfLife", () => {
    test("takes the answer of a running server with its memory, which reports no start", () => {
        const answer = {kind: "alive", residentBytes: 120_000_000};
        expect([isHostedGameServerSignOfLife(answer), isHostedGameServerReport(answer)]).toEqual([true, false]);
    });

    test("refuses anything else", () => {
        for (const wrong of [undefined, null, "alive", {kind: "alive"}, {kind: "alive", residentBytes: "1"}, {kind: "alive", residentBytes: Number.NaN}, {kind: "listening", residentBytes: 1}]) expect([wrong, isHostedGameServerSignOfLife(wrong)]).toEqual([wrong, false]);
    });
});
