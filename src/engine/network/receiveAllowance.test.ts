import {beforeEach, describe, expect, test} from "../testing/harness";
import {DEFAULT_CLIENT_RECEIVE_LIMITS, ReceiveAllowance} from "./receiveAllowance";
import type {ReceiveLimits} from "./receiveAllowance";

const SECOND_MS = 1000;
const HOUR_MS = 3_600_000;
const SMALL_MESSAGE_BYTES = 43;
const MESSAGES_AFTER_A_STALL = 610;
const ENDLESS_MESSAGES = 1_000_000;
const SLOW: ReceiveLimits = {bytesPerSecond: 1000, messagesPerSecond: 10};
const LARGEST_MESSAGE_BYTES = 5000;

let nowMs: number;

function allowanceOf(limits: ReceiveLimits, largestMessageBytes?: number): ReceiveAllowance {
    return new ReceiveAllowance(limits, () => nowMs, largestMessageBytes);
}

function takenAtOnce(allowance: ReceiveAllowance, messageBytes: number): number {
    let taken = 0;
    while (taken < ENDLESS_MESSAGES && allowance.takes(messageBytes)) taken++;
    return taken;
}

describe("ReceiveAllowance", () => {
    beforeEach(() => {
        nowMs = 0;
    });

    test("takes a second's worth of messages at once and refuses the next one, naming the limit", () => {
        const allowance = allowanceOf(DEFAULT_CLIENT_RECEIVE_LIMITS);
        expect(takenAtOnce(allowance, SMALL_MESSAGE_BYTES)).toBe(1000);
        expect(allowance.exceededText).toBe("1000 messages");
    });

    test("takes a second's worth of bytes at once and refuses the next one, naming the limit", () => {
        const allowance = allowanceOf(DEFAULT_CLIENT_RECEIVE_LIMITS);
        expect([allowance.takes(262_144), allowance.takes(1), allowance.exceededText]).toEqual([true, false, "262144 bytes"]);
    });

    test("takes what waited during a stall of ten seconds, and play right after it", () => {
        const allowance = allowanceOf(DEFAULT_CLIENT_RECEIVE_LIMITS);
        for (let count = 0; count < MESSAGES_AFTER_A_STALL; count++) expect(allowance.takes(SMALL_MESSAGE_BYTES)).toBe(true);
        expect(takenAtOnce(allowance, SMALL_MESSAGE_BYTES)).toBe(1000 - MESSAGES_AFTER_A_STALL);
    });

    test("fills evenly, up to one second's worth", () => {
        const byMessages = allowanceOf(SLOW), byBytes = allowanceOf(SLOW);
        for (let count = 0; count < 10; count++) byMessages.takes(0);
        byBytes.takes(1000);
        for (let tenth = 0; tenth < 20; tenth++) {
            nowMs += SECOND_MS / 10;
            expect([byMessages.takes(0), byBytes.takes(100)]).toEqual([true, true]);
        }
        expect([byMessages.takes(0), byBytes.takes(1)]).toEqual([false, false]);
        nowMs += HOUR_MS;
        expect([takenAtOnce(byMessages, 0), takenAtOnce(byBytes, 500)]).toEqual([10, 2]);
    });

    test("holds one message of the largest size, which then fills at the usual rate", () => {
        const allowance = allowanceOf(SLOW, LARGEST_MESSAGE_BYTES);
        expect(allowance.takes(LARGEST_MESSAGE_BYTES)).toBe(true);
        nowMs += SECOND_MS;
        expect([allowance.takes(1000), allowance.takes(1)]).toEqual([true, false]);
    });
});
