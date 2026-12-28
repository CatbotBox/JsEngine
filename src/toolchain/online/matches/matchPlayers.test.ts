import {beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {MATCH_ANSWER_TIMEOUT_MS, MATCH_LIMITS, MatchPlayer, MAX_PLAYER_MESSAGE_BYTES, MAX_WAITING_BYTES, PLAYER_LIMITS} from "./matchPlayers";
import {FakeBrowser, FakeMatchSocket, ManualClock} from "./matchTestRig";

const PORT = 43210;
const SECOND_MS = 1000;
const NORMAL_CLOSE = 1000;
const HELLO = [1, 2, 3];

let clock: ManualClock;
let browser: FakeBrowser;
let match: FakeMatchSocket;
let player: MatchPlayer;
let departures: number;
let closesAtDrops: number[];

function send(bytes: number): void {
    player.received(new Uint8Array(bytes));
}

function endings(): readonly unknown[] {
    return [browser.closes, match.closeCodes, departures];
}

function sentUntilClosed(bytes: number): number {
    let sent = 0;
    while (departures === 0) {
        send(bytes);
        sent++;
    }
    return sent - 1;
}

const STILL_THERE = [0, [], 0];
const ENDED = [1, [NORMAL_CLOSE], 1];

describe("a player's connection to a match", () => {
    beforeEach(() => {
        clock = new ManualClock();
        browser = new FakeBrowser();
        match = new FakeMatchSocket(PORT);
        departures = 0;
        closesAtDrops = [];
        player = new MatchPlayer({browser, match, clock, dropped: () => closesAtDrops.push(browser.closes), left: () => departures++});
        player.opened();
    });

    test("passes messages on unchanged, in order, also those from before the match answered", () => {
        player.received(Uint8Array.from(HELLO));
        player.received(new Uint8Array(0));
        expect(match.sent).toEqual([]);
        match.open();
        player.received(Uint8Array.of(4));
        match.deliver(Uint8Array.of(9, 8).buffer);
        expect([match.binaryType, match.sent, browser.received]).toEqual(["arraybuffer", [HELLO, [], [4]], [[9, 8]]]);
        expect(endings()).toEqual(STILL_THERE);
    });

    test("ends on both sides when either closes, and says so once", () => {
        match.open();
        match.drop();
        match.drop();
        player.closed();
        player.end();
        expect(endings()).toEqual(ENDED);
        match.deliver(Uint8Array.of(1).buffer);
        send(1);
        expect([browser.received, match.sent]).toEqual([[], []]);
    });

    test("closes the match's side when the browser is gone", () => {
        match.open();
        player.closed();
        expect(endings()).toEqual([0, [NORMAL_CLOSE], 1]);
    });

    test("closes a match's socket that opens after the player has left", () => {
        player.closed();
        match.open();
        expect([match.closeCodes, match.sent]).toEqual([[NORMAL_CLOSE, NORMAL_CLOSE], []]);
        clock.pass(MATCH_ANSWER_TIMEOUT_MS * 2);
        expect(departures).toBe(1);
    });

    test("waits ten seconds for a match that does not answer", () => {
        clock.pass(MATCH_ANSWER_TIMEOUT_MS - 1);
        expect(endings()).toEqual(STILL_THERE);
        clock.pass(1);
        expect(endings()).toEqual(ENDED);
    });

    test("ends when the match sends more than two MiB a second", () => {
        match.open();
        const message = new Uint8Array(MAX_PLAYER_MESSAGE_BYTES);
        for (let second = 0; second < 5; second++) {
            for (let sent = 0; sent + message.length <= MATCH_LIMITS.bytesPerSecond; sent += message.length) match.deliver(message.buffer);
            clock.pass(SECOND_MS);
        }
        expect(endings()).toEqual(STILL_THERE);
        for (let sent = 0; sent <= MATCH_LIMITS.bytesPerSecond; sent += message.length) match.deliver(message.buffer);
        expect(endings()).toEqual(ENDED);
    });

    test("ends when the match sends more than 4000 messages a second", () => {
        match.open();
        for (let count = 0; count < MATCH_LIMITS.messagesPerSecond; count++) match.deliver(new ArrayBuffer(1));
        expect(endings()).toEqual(STILL_THERE);
        match.deliver(new ArrayBuffer(1));
        expect(endings()).toEqual(ENDED);
    });

    test("ends when the match could not be reached, or sends text", () => {
        match.onerror?.({});
        expect(endings()).toEqual(ENDED);
        const other = new FakeMatchSocket(PORT), otherBrowser = new FakeBrowser();
        new MatchPlayer({browser: otherBrowser, match: other, clock, dropped: () => undefined, left: () => undefined});
        other.open();
        other.deliver("text");
        expect([otherBrowser.received, otherBrowser.closes]).toEqual([[], 1]);
    });

    test("says once that the match dropped it, before the browser hears of it", () => {
        match.open();
        match.onerror?.({});
        match.drop();
        expect([closesAtDrops, endings()]).toEqual([[0], ENDED]);
    });

    test("is dropped by a close without a code of its own, also before the match answered", () => {
        match.drop();
        match.onerror?.({});
        expect([closesAtDrops, endings()]).toEqual([[0], ENDED]);
    });

    test("is not dropped when the match closes it on purpose or the player leaves", () => {
        match.open();
        match.closeWith(NORMAL_CLOSE);
        match.drop();
        expect([closesAtDrops, endings()]).toEqual([[], ENDED]);
        const other = new FakeMatchSocket(PORT), leaving = new MatchPlayer({browser, match: other, clock, dropped: () => closesAtDrops.push(browser.closes), left: () => undefined});
        leaving.closed();
        other.drop();
        other.onerror?.({});
        expect(closesAtDrops).toEqual([]);
    });

    test("ends with a message above 64 KiB", () => {
        match.open();
        send(MAX_PLAYER_MESSAGE_BYTES);
        expect([match.sent.length, endings()]).toEqual([1, STILL_THERE]);
        send(MAX_PLAYER_MESSAGE_BYTES + 1);
        expect([match.sent.length, endings()]).toEqual([1, ENDED]);
    });

    test("ends when large messages come faster than 256 KiB a second", () => {
        match.open();
        for (let second = 0; second < 10; second++) {
            for (let count = 0; count < 4; count++) send(MAX_PLAYER_MESSAGE_BYTES);
            clock.pass(SECOND_MS);
        }
        expect(endings()).toEqual(STILL_THERE);
        expect(sentUntilClosed(MAX_PLAYER_MESSAGE_BYTES)).toBe(4);
        expect(endings()).toEqual(ENDED);
    });

    test("ends when tiny messages come too fast, but takes ten seconds of play at once after a stall", () => {
        match.open();
        for (let count = 0; count < 610; count++) send(43);
        expect(endings()).toEqual(STILL_THERE);
        clock.pass(SECOND_MS);
        expect(sentUntilClosed(0)).toBe(PLAYER_LIMITS.messagesPerSecond);
    });

    test("keeps at most 256 KiB waiting for a match that does not answer", () => {
        for (let second = 0; second < 4; second++) {
            send(MAX_PLAYER_MESSAGE_BYTES);
            clock.pass(SECOND_MS);
        }
        expect(endings()).toEqual(STILL_THERE);
        send(1);
        expect(endings()).toEqual(ENDED);
        match.open();
        expect(match.sent).toEqual([]);
    });

    test("ends when the match reads too slowly", () => {
        match.open();
        match.bufferedAmount = MAX_WAITING_BYTES;
        send(1);
        expect(endings()).toEqual(STILL_THERE);
        match.bufferedAmount++;
        send(1);
        expect(endings()).toEqual(ENDED);
    });
});
