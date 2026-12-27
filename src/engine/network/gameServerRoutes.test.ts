import {describe, expect, test} from "../testing/harness";
import {gameServerStartRequestOfText, gameServerStopRequestOfText, isHostedPort, startedGameServerOfText} from "./gameServerRoutes";

describe("game server requests", () => {
    test("a hosted port is any free one or an unreserved one", () => {
        expect([0, 1024, 7790, 65535].every(isHostedPort)).toBe(true);
        expect([-1, 80, 1023, 65536, 7790.5, Number.NaN, "7790", null, undefined].some(isHostedPort)).toBe(false);
    });

    test("a start request keeps its port and nothing else", () => {
        expect(gameServerStartRequestOfText(`{"port":7790,"script":"/tmp/other.js","directory":"/"}`)).toEqual({port: 7790});
        for (const text of ["", "7790", "null", "[]", "{}", `{"port":"7790"}`, `{"port":80}`, "{"]) expect(gameServerStartRequestOfText(text)).toBe(undefined);
    });

    test("a stop request names a server by its id", () => {
        expect(gameServerStopRequestOfText(`{"id":2,"port":1}`)).toEqual({id: 2});
        for (const text of ["", "{}", `{"id":"2"}`]) expect(gameServerStopRequestOfText(text)).toBe(undefined);
    });

    test("a started server has an id, the port it listens on and its addresses", () => {
        const started = {id: 1, port: 7790, lanAddresses: ["10.0.0.5"]};
        expect(startedGameServerOfText(JSON.stringify(started))).toEqual(started);
        for (const broken of [{...started, id: undefined}, {...started, port: 0}, {...started, lanAddresses: [1]}, {...started, lanAddresses: undefined}]) {
            expect(startedGameServerOfText(JSON.stringify(broken))).toBe(undefined);
        }
    });
});
