import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {NetworkCloseReason} from "../../engine/network/networkCloseReason";
import type {NetworkLinkSettings, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {CollabRole} from "../project/collabProtocol";
import {CollabRoom} from "../project/collabRoom";
import type {HttpRequestInit, HttpResponseLike} from "../project/httpFetch";
import type {StreamingResponse} from "../project/serverEvents";
import {STREAMED_MEMBER_QUERY_PARAMETER, streamedFrame, StreamedFrameReader} from "../project/streamedFrames";
import {STREAM_ENDED, StreamedSessionTransport} from "../project/streamedSessionTransport";
import {HttpError} from "./httpError";
import {SessionTestMember, waitUntil} from "./sessionTestMember";
import {StreamedSessions} from "./streamedSessions";

const PROJECT = "game";
const ORIGIN = "http://localhost";
const SESSION_URL = "/session";
const LINK_SETTINGS: NetworkLinkSettings = {maxMessageBytes: 1024 * 1024, pingIntervalMs: 50, timeoutMs: 500};
const TIMEOUTS_WAITED = 3;
const UNREAD_LIMIT_BYTES = 4096;
const MESSAGE_BYTES = 1000;
const MOST_BYTES = 4096;
const SMALLEST_CHUNKS = [1, 3, 4, 5, 64];
const NEVER_UPDATES = () => () => undefined;

const rooms: CollabRoom[] = [];

afterEach(() => {
    for (const room of rooms.splice(0)) room.close();
});

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function transportTo(sessions: StreamedSessions, accept: Parameters<StreamedSessions["open"]>[2]): StreamedSessionTransport {
    return new StreamedSessionTransport(async (url: string, init?: HttpRequestInit) => {
        const request = new Request(new URL(url, ORIGIN), init as RequestInit);
        if (request.method === "GET") return sessions.open(PROJECT, request, accept, {}) as HttpResponseLike & StreamingResponse;
        try {
            await sessions.deliver(PROJECT, new URL(request.url).searchParams.get(STREAMED_MEMBER_QUERY_PARAMETER), request);
            return new Response(null) as HttpResponseLike & StreamingResponse;
        } catch (error) {
            return new Response(null, {status: (error as HttpError).status}) as HttpResponseLike & StreamingResponse;
        }
    });
}

class Side implements NetworkTransportHandlers {
    public connection: NetworkTransportConnection | undefined;
    public openedCount = 0;
    public readonly messages: Uint8Array[] = [];
    public readonly closes: [NetworkCloseReason, string][] = [];

    public opened(): void {
        this.openedCount++;
    }

    public received(message: Uint8Array): void {
        this.messages.push(message);
    }

    public closed(reason: NetworkCloseReason, detail: string): void {
        this.closes.push([reason, detail]);
    }
}

function connected(sessions: StreamedSessions = new StreamedSessions()): {readonly client: Side; readonly server: Side} {
    const client = new Side(), server = new Side();
    const accept = (connection: NetworkTransportConnection): NetworkTransportHandlers => Object.assign(server, {connection});
    client.connection = transportTo(sessions, accept).connect(SESSION_URL, client);
    return {client, server};
}

describe("the streamed session", () => {
    test("messages keep their order and their bytes both ways, however the stream is cut", async () => {
        const messages = [new Uint8Array(0), new Uint8Array([7]), new Uint8Array(300).map((_, index) => index)];
        const stream = new Uint8Array(messages.flatMap(message => [...streamedFrame(message)]));
        for (const chunkBytes of [...SMALLEST_CHUNKS, stream.length]) {
            const reader = new StreamedFrameReader(MOST_BYTES), read: Uint8Array[] = [];
            for (let start = 0; start < stream.length; start += chunkBytes) read.push(...reader.push(stream.slice(start, start + chunkBytes)));
            expect(read.map(message => [...message])).toEqual(messages.map(message => [...message]));
        }
        expect(() => new StreamedFrameReader(MOST_BYTES).push(streamedFrame(new Uint8Array(MOST_BYTES + 1)))).toThrow("above the");
        const {client, server} = connected();
        expect(await waitUntil(() => client.openedCount === 1)).toBe(true);
        for (let index = 0; index < MESSAGE_BYTES; index++) {
            client.connection!.send(new Uint8Array([index % 7, index % 11]));
            server.connection!.send(new Uint8Array([index % 5]));
        }
        expect(await waitUntil(() => server.messages.length === MESSAGE_BYTES && client.messages.length === MESSAGE_BYTES)).toBe(true);
        expect(server.messages.every((message, index) => message[0] === index % 7 && message[1] === index % 11)).toBe(true);
        expect(client.messages.every((message, index) => message[0] === index % 5)).toBe(true);
        client.connection!.close();
    });

    test("either side ends it after what it still sent, and the other hears that it was closed", async () => {
        const sessions = new StreamedSessions();
        const first = connected(sessions);
        await waitUntil(() => first.client.openedCount === 1);
        first.client.connection!.send(new Uint8Array([1]));
        first.client.connection!.close();
        expect(await waitUntil(() => first.server.closes.length === 1)).toBe(true);
        expect([first.server.messages.length, first.server.closes[0][0], first.client.closes, sessions.memberCount]).toEqual([1, NetworkCloseReason.ClosedByPeer, [], 0]);
        const second = connected(sessions);
        await waitUntil(() => second.client.openedCount === 1);
        second.server.connection!.send(new Uint8Array([2]));
        second.server.connection!.close();
        expect(await waitUntil(() => second.client.closes.length === 1)).toBe(true);
        expect([second.client.messages.length, second.client.closes, second.server.closes, sessions.memberCount]).toEqual([1, [[NetworkCloseReason.ClosedByPeer, STREAM_ENDED]], [], 0]);
    });

    test("a member that reads too slowly is cut off once more than the limit waits for it", async () => {
        const sessions = new StreamedSessions(UNREAD_LIMIT_BYTES), server = new Side();
        const response = sessions.open(PROJECT, new Request(ORIGIN), connection => Object.assign(server, {connection}), {});
        let sent = 0;
        while (server.closes.length === 0 && sent < UNREAD_LIMIT_BYTES) {
            server.connection!.send(new Uint8Array(MESSAGE_BYTES));
            sent += MESSAGE_BYTES;
        }
        expect([server.closes[0][0], sent <= UNREAD_LIMIT_BYTES + MESSAGE_BYTES, sessions.memberCount]).toEqual([NetworkCloseReason.TransportError, true, 0]);
        expect(server.closes[0][1].includes("reads too slowly")).toBe(true);
        const reader = response.body!.getReader();
        expect(await reader.read().then(() => reader.read()).then(() => "read", () => "broke off")).toBe("broke off");
    });

    test("a member whose own timers never run, as in a hidden browser tab, stays; one whose stream is gone is dropped", async () => {
        const room = new CollabRoom({linkSettings: LINK_SETTINGS});
        rooms.push(room);
        const transport = transportTo(new StreamedSessions(), room.acceptor({role: CollabRole.Editor}));
        const hidden = new SessionTestMember(transport, SESSION_URL, "Hidden", LINK_SETTINGS, NEVER_UPDATES);
        expect(await hidden.sees("Hidden")).toBe(true);
        await sleep(TIMEOUTS_WAITED * LINK_SETTINGS.timeoutMs);
        expect([hidden.closes, room.memberCount]).toEqual([[], 1]);
        const ana = new SessionTestMember(transport, SESSION_URL, "Ana", LINK_SETTINGS);
        expect(await hidden.sees("Hidden,Ana")).toBe(true);
        ana.leave();
        expect(await hidden.sees("Hidden")).toBe(true);
        hidden.leave();
    });
});
