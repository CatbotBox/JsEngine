import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {MOST_REMEMBERED_CLIENTS} from "../../engine/online/limitedRequests";
import {NEW_NAME_ALLOWANCE, POST_ALLOWANCE, READ_ALLOWANCE, RequestLimits} from "./requestLimits";

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 3600;
const MS_PER_SECOND = 1000;
const START_MS = 5_000_000;
const PLAYER = "203.0.113.7";
const OTHER_PLAYER = "203.0.113.8";

let nowMs: number;
let limits: RequestLimits;

function passSeconds(seconds: number): void {
    nowMs += seconds * MS_PER_SECOND;
}

function post(client: string | undefined): number | undefined {
    return limits.secondsToWaitOrCountPost(client);
}

function read(client: string | undefined): number | undefined {
    return limits.secondsToWaitOrCountRead(client);
}

function useNewName(client: string | undefined): number | undefined {
    return limits.secondsToWaitOrCountNewName(client);
}

function allowedOf(tries: number, request: (index: number) => number | undefined): number {
    return Array.from({length: tries}, (_, index) => request(index)).filter(wait => wait === undefined).length;
}

describe("request limits", () => {
    beforeEach(() => {
        nowMs = START_MS;
        limits = new RequestLimits(() => nowMs);
    });

    test("let each client post 60 scores, read 120 times and bring 8 new names, each with its own wait", () => {
        expect(allowedOf(100, () => post(PLAYER))).toBe(60);
        expect(allowedOf(200, () => read(PLAYER))).toBe(120);
        expect(allowedOf(20, () => useNewName(PLAYER))).toBe(8);
        expect([post(PLAYER), read(PLAYER), useNewName(PLAYER)]).toEqual([MINUTE_SECONDS, MINUTE_SECONDS, HOUR_SECONDS]);
        expect([post(OTHER_PLAYER), read(OTHER_PLAYER), useNewName(OTHER_PLAYER)]).toEqual([undefined, undefined, undefined]);
    });

    test("tell the rest of the wait and let the client on after it", () => {
        post(PLAYER);
        passSeconds(20.5);
        expect(allowedOf(100, () => post(PLAYER))).toBe(59);
        expect(post(PLAYER)).toBe(40);
        passSeconds(39.4);
        expect(post(PLAYER)).toBe(1);
        passSeconds(0.1);
        expect(allowedOf(100, () => post(PLAYER))).toBe(60);
    });

    test("bound all clients together", () => {
        expect(allowedOf(700, index => post(`client ${index}`))).toBe(POST_ALLOWANCE.total);
        expect(allowedOf(3100, index => read(`client ${index}`))).toBe(READ_ALLOWANCE.total);
        expect(allowedOf(200, index => useNewName(`client ${index}`))).toBe(NEW_NAME_ALLOWANCE.total);
        expect(post(PLAYER)).toBe(MINUTE_SECONDS);
        passSeconds(MINUTE_SECONDS);
        expect(post(PLAYER)).toBeUndefined();
    });

    test("hold unknown clients to the total only", () => {
        expect(allowedOf(700, () => post(undefined))).toBe(POST_ALLOWANCE.total);
        expect(post(PLAYER)).toBe(MINUTE_SECONDS);
    });

    test("count no refused request, neither in the total nor for the client", () => {
        expect(allowedOf(5000, () => post(PLAYER))).toBe(POST_ALLOWANCE.perClient);
        expect(allowedOf(700, () => post(undefined))).toBe(POST_ALLOWANCE.total - POST_ALLOWANCE.perClient);
        passSeconds(MINUTE_SECONDS / 2);
        expect(allowedOf(50, () => post(OTHER_PLAYER))).toBe(0);
        passSeconds(MINUTE_SECONDS / 2);
        expect(allowedOf(100, () => post(OTHER_PLAYER))).toBe(POST_ALLOWANCE.perClient);
    });

    test("forget the oldest client when there are too many", () => {
        expect(allowedOf(200, () => read(PLAYER))).toBe(READ_ALLOWANCE.perClient);
        allowedOf(MOST_REMEMBERED_CLIENTS - 1, index => read(`client ${index}`));
        expect(read(PLAYER)).toBe(MINUTE_SECONDS);
        read("one more");
        expect(read(PLAYER)).toBeUndefined();
    });
});
