import {describe, expect, test} from "../../engine/testing/harness";
import {HostedServerReach, isHostedGameServerRequest} from "./hostedGameServerMessages";

const START = {kind: "start", port: 7790, directory: "/game/web/tanks"};

describe("isHostedGameServerRequest", () => {
    test("takes a start for either reach, and a stop", () => {
        for (const reach of Object.values(HostedServerReach)) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, true]);
        expect(isHostedGameServerRequest({kind: "stop"})).toBe(true);
    });

    test("refuses a start that doesn't say who may reach the server", () => {
        for (const reach of [undefined, null, "", "everyone", "LocalNetwork", 0]) expect([reach, isHostedGameServerRequest({...START, reach})]).toEqual([reach, false]);
    });

    test("refuses a start without a usable port or folder", () => {
        const reach = HostedServerReach.ThisComputer;
        for (const wrong of [{port: 80}, {port: "7790"}, {directory: undefined}, {kind: "restart"}]) expect([wrong, isHostedGameServerRequest({...START, reach, ...wrong})]).toEqual([wrong, false]);
    });
});
