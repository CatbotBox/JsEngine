import {describe, expect, test} from "../../engine/testing/harness";
import {hostedGameRequestOf, MAX_PLAYER_MESSAGE_BYTES, openedHostedGameOf} from "./hostedGameApi";
import {playerFrame, PlayerFrameKind, playerFrameOf, readAmountOf, readFrame} from "./playerFrames";
import {StreamedFrameReader} from "./streamedFrames";

const PORT = 7790;
const PLAYER = 70_000;
const MAX_FRAME_BYTES = 1024;

function payloadOf(frame: Uint8Array): Uint8Array {
    return new StreamedFrameReader(MAX_FRAME_BYTES).push(frame)[0];
}

describe("a request to host a game", () => {
    test("names a port a game may take and a message cap the project server carries", () => {
        const text = (maxMessageBytes: unknown, port: unknown = PORT): string => JSON.stringify({port, maxMessageBytes});
        expect(hostedGameRequestOf(text(MAX_PLAYER_MESSAGE_BYTES))).toEqual({port: PORT, maxMessageBytes: MAX_PLAYER_MESSAGE_BYTES});
        for (const refused of [text(0), text(1.5), text("9"), text(undefined), text(MAX_PLAYER_MESSAGE_BYTES + 1), text(1, 80), text(1, "7790"), "", "null", "[]"]) expect([refused, hostedGameRequestOf(refused)]).toEqual([refused, undefined]);
    });

    test("is answered with the game's id and address", () => {
        const opened = {id: "abc", port: PORT, lanAddresses: ["192.168.1.20"]};
        expect(openedHostedGameOf(JSON.stringify(opened))).toEqual(opened);
        for (const wrong of [{...opened, id: 1}, {...opened, lanAddresses: "192.168.1.20"}, null]) expect(openedHostedGameOf(JSON.stringify(wrong))).toBe(undefined);
    });
});

describe("a frame about a player", () => {
    test("keeps its kind, player and bytes", () => {
        for (const kind of [PlayerFrameKind.Joined, PlayerFrameKind.Message, PlayerFrameKind.Left]) {
            const {bytes, ...named} = playerFrameOf(payloadOf(playerFrame(kind, PLAYER, new Uint8Array([1, 2]))))!;
            expect([named, [...bytes]]).toEqual([{kind, player: PLAYER}, [1, 2]]);
        }
        const amount = {messages: 64, bytes: 65_536};
        expect(readAmountOf(playerFrameOf(payloadOf(readFrame(PLAYER, amount)))!)).toEqual(amount);
    });

    test("that is cut short or of an unknown kind is none", () => {
        const read = payloadOf(readFrame(PLAYER, {messages: 1, bytes: 1})), message = payloadOf(playerFrame(PlayerFrameKind.Message, PLAYER));
        const unknown = message.slice();
        unknown[0] = 9;
        for (const payload of [read.slice(0, read.length - 1), message.slice(0, message.length - 1), unknown, new Uint8Array(0)]) expect(playerFrameOf(payload)).toBe(undefined);
    });
});
