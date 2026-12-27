import {errorText} from "../../engine/debugging/errorText";
import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import type {HostedGameFetch, HostedGameLinkListener, SendAgainLimits} from "../project/hostedGameLink";
import {HostedGameLink, HOSTING_CONNECTION_LOST} from "../project/hostedGameLink";
import {HOSTED_GAME_QUERY_PARAMETER} from "../project/hostedGameApi";
import {playerFrame, PlayerFrameKind, playerFrameOf, readFrame} from "../project/playerFrames";
import type {PlayerFrame} from "../project/playerFrames";
import type {HttpRequestInit} from "../project/httpFetch";
import {streamedFrame} from "../project/streamedFrames";
import {HttpError} from "./httpError";
import {BATCH_NEEDED, HOSTED_GAME_LIMITS, HostedGames, MALFORMED_PLAYER_FRAME, UNKNOWN_HOSTED_GAME} from "./hostedGames";
import type {HostedGameLimits} from "./hostedGames";
import {waitUntil} from "./sessionTestMember";

const ORIGIN = "http://localhost";
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const NO_HEADERS = {};
const MAX_MESSAGE_BYTES = 1024;
const HALF_MESSAGE_BYTES = MAX_MESSAGE_BYTES / 2;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const TWO_PLAYERS: HostedGameLimits = {...HOSTED_GAME_LIMITS, maxPlayers: 2};
const FEW_UNREAD: HostedGameLimits = {...HOSTED_GAME_LIMITS, maxUnreadMessages: 3};
const QUICK_KEEP_ALIVE: HostedGameLimits = {...HOSTED_GAME_LIMITS, keepAliveMs: 5};
const KEEP_ALIVES_WAITED_MS = 40;
const QUICKLY_AGAIN: SendAgainLimits = {pauseMs: 2, giveUpAfterMs: 100};
const FAILED_TO_FETCH = "Failed to fetch";
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;

const opened: HostedGames[] = [];
const sockets: WebSocket[] = [];

afterEach(() => {
    for (const games of opened.splice(0)) games.close();
    for (const socket of sockets.splice(0)) socket.close();
});

class Heard implements HostedGameLinkListener {
    public readonly frames: PlayerFrame[] = [];
    public readonly reasons: string[] = [];

    public received(frames: Uint8Array[]): void {
        this.frames.push(...frames.map(frame => playerFrameOf(frame)!));
    }

    public ended(reason: string): void {
        this.reasons.push(reason);
    }

    public count(kind: PlayerFrameKind, player: number = FIRST_PLAYER): number {
        return this.frames.filter(frame => frame.kind === kind && frame.player === player).length;
    }
}

function gamesWith(limits?: HostedGameLimits): HostedGames {
    const games = new HostedGames(limits);
    opened.push(games);
    return games;
}

function fetchTo(games: HostedGames): HostedGameFetch {
    return (async (url: string, init?: HttpRequestInit) => {
        const request = new Request(new URL(url, ORIGIN), init as RequestInit), id = new URL(request.url).searchParams.get(HOSTED_GAME_QUERY_PARAMETER);
        try {
            if (id === null) return await games.open(request, await request.json(), NO_HEADERS);
            await games.deliver(request);
            return Response.json({});
        } catch (error) {
            const {status, message} = error as HttpError;
            return Response.json({error: message}, {status});
        }
    }) as unknown as HostedGameFetch;
}

async function hosted(games: HostedGames, askedPort = ANY_FREE_PORT, fetch = fetchTo(games)): Promise<{readonly link: HostedGameLink; readonly heard: Heard; readonly port: number}> {
    const link = await HostedGameLink.open(fetch, NO_HEADERS, {port: askedPort, maxMessageBytes: MAX_MESSAGE_BYTES}, QUICKLY_AGAIN), heard = new Heard();
    link.follow(heard);
    return {link, heard, port: link.address.port};
}

class Player {
    public readonly messages: number[][] = [];
    public closed = false;
    public readonly socket: WebSocket;

    public constructor(port: number) {
        this.socket = new WebSocket(`ws://${LOOPBACK}:${port}`);
        this.socket.binaryType = "arraybuffer";
        this.socket.onmessage = ({data}) => this.messages.push([...new Uint8Array(data as ArrayBuffer)]);
        this.socket.onclose = () => this.closed = true;
        sockets.push(this.socket);
    }

    public static async joined(port: number): Promise<Player> {
        const player = new Player(port);
        expect(await waitUntil(() => player.socket.readyState === WebSocket.OPEN)).toBe(true);
        return player;
    }
}

function takesConnections(port: number): Promise<boolean> {
    return fetch(`http://${LOOPBACK}:${port}/`).then(() => true, () => false);
}

async function isFreed(port: number): Promise<boolean> {
    for (let attempt = 0; attempt < 100; attempt++) {
        if (!await takesConnections(port)) return true;
        await new Promise(done => setTimeout(done, 10));
    }
    return false;
}

async function refusalOf(attempt: Promise<unknown>): Promise<[number, string]> {
    const error = await attempt.then(() => undefined, (thrown: unknown) => thrown);
    return [(error as HttpError).status, (error as HttpError).message];
}

describe("a hosted game's port", () => {
    test("passes each player's messages to the one who hosts and the answers to the player they are for", async () => {
        const {link, heard, port} = await hosted(gamesWith()), first = await Player.joined(port), second = await Player.joined(port);
        first.socket.send(new Uint8Array([1, 2]));
        second.socket.send(new Uint8Array([3]));
        expect(await waitUntil(() => heard.count(PlayerFrameKind.Message) === 1 && heard.count(PlayerFrameKind.Message, SECOND_PLAYER) === 1)).toBe(true);
        link.send([playerFrame(PlayerFrameKind.Message, SECOND_PLAYER, new Uint8Array([9])), playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([8, 7]))]);
        expect(await waitUntil(() => first.messages.length + second.messages.length === 2)).toBe(true);
        expect([first.messages, second.messages]).toEqual([[[8, 7]], [[9]]]);
        first.socket.close();
        expect(await waitUntil(() => heard.count(PlayerFrameKind.Left) === 1)).toBe(true);
        link.send([playerFrame(PlayerFrameKind.Left, SECOND_PLAYER)]);
        expect(await waitUntil(() => second.closed)).toBe(true);
    });

    test("is free again once the one who hosts closes it, goes away or the project server stops, and its players are let go", async () => {
        const games = gamesWith(), {link: first, port} = await hosted(games);
        first.close();
        expect(await isFreed(port)).toBe(true);
        const endings: readonly ((link: HostedGameLink) => void)[] = [link => link.close(), () => games.close()];
        for (const end of endings) {
            const {link} = await hosted(games, port), player = await Player.joined(port);
            end(link);
            expect([await isFreed(port), await waitUntil(() => player.closed), games.count]).toEqual([true, true, 0]);
        }
        const response = await games.open(new Request(ORIGIN), {port, maxMessageBytes: MAX_MESSAGE_BYTES}, NO_HEADERS);
        await response.body!.cancel();
        expect([await isFreed(port), games.count]).toEqual([true, 0]);
    });

    test("that another program has is refused with the reason, and leaves nothing open", async () => {
        const games = gamesWith(), {port} = await hosted(gamesWith());
        const refusal = await hosted(games, port).then(() => "", errorText);
        expect([refusal.includes(`port ${port} is already in use`), games.count]).toEqual([true, 0]);
    });

    test("tells the one who hosts when the project server ends it", async () => {
        const games = gamesWith(), {heard} = await hosted(games);
        games.close();
        expect(await waitUntil(() => heard.reasons.length > 0)).toBe(true);
        expect(heard.reasons).toEqual([HOSTING_CONNECTION_LOST]);
    });

    test("keeps the stream busy without telling the one who hosts of a player", async () => {
        const {heard} = await hosted(gamesWith(QUICK_KEEP_ALIVE));
        await new Promise(done => setTimeout(done, KEEP_ALIVES_WAITED_MS));
        expect([heard.frames, heard.reasons]).toEqual([[], []]);
    });
});

describe("a player of a hosted game", () => {
    test("above the most a game takes is turned away, and a place that is left can be taken", async () => {
        const {heard, port} = await hosted(gamesWith(TWO_PLAYERS)), first = await Player.joined(port);
        await Player.joined(port);
        const third = new Player(port);
        expect(await waitUntil(() => third.closed)).toBe(true);
        first.socket.close();
        expect(await waitUntil(() => heard.count(PlayerFrameKind.Left) === 1)).toBe(true);
        await Player.joined(port);
        expect(await waitUntil(() => heard.frames.filter(({kind}) => kind === PlayerFrameKind.Joined).length === 3)).toBe(true);
    });

    test("who sends more than the game reads is dropped, and the others play on", async () => {
        const {link, heard, port} = await hosted(gamesWith(FEW_UNREAD)), flooding = await Player.joined(port), other = await Player.joined(port);
        for (let sent = 0; sent < 50; sent++) flooding.socket.send(new Uint8Array(HALF_MESSAGE_BYTES));
        expect(await waitUntil(() => flooding.closed && heard.count(PlayerFrameKind.Left) === 1)).toBe(true);
        expect(heard.count(PlayerFrameKind.Message)).toBe(FEW_UNREAD.maxUnreadMessages);
        link.send([playerFrame(PlayerFrameKind.Message, SECOND_PLAYER, new Uint8Array([5]))]);
        expect(await waitUntil(() => other.messages.length === 1)).toBe(true);
    });

    test("whose messages are read may go on sending", async () => {
        const {link, heard, port} = await hosted(gamesWith(FEW_UNREAD)), player = await Player.joined(port);
        for (let round = 1; round <= 4; round++) {
            for (let sent = 0; sent < FEW_UNREAD.maxUnreadMessages; sent++) player.socket.send(new Uint8Array([round]));
            expect(await waitUntil(() => heard.count(PlayerFrameKind.Message) === round * FEW_UNREAD.maxUnreadMessages)).toBe(true);
            link.send([readFrame(FIRST_PLAYER, {messages: FEW_UNREAD.maxUnreadMessages, bytes: FEW_UNREAD.maxUnreadMessages}), playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([round]))]);
            expect(await waitUntil(() => player.messages.length === round)).toBe(true);
        }
        expect(player.closed).toBe(false);
    });

    test("who sends a message above the game's cap is dropped", async () => {
        const {heard, port} = await hosted(gamesWith()), player = await Player.joined(port);
        player.socket.send(new Uint8Array(MAX_MESSAGE_BYTES + 1));
        expect(await waitUntil(() => player.closed && heard.count(PlayerFrameKind.Left) === 1)).toBe(true);
        expect(heard.count(PlayerFrameKind.Message)).toBe(0);
    });
});

describe("messages to a hosted game's players", () => {
    const losing = (games: HostedGames, lost: {requests: number, answers: number}): HostedGameFetch => (async (url: string, init?: HttpRequestInit) => {
        if (!url.includes(HOSTED_GAME_QUERY_PARAMETER + "=")) return await fetchTo(games)(url, init);
        if (lost.requests-- > 0) throw new TypeError(FAILED_TO_FETCH);
        const answer = await fetchTo(games)(url, init);
        if (lost.answers-- > 0) throw new TypeError(FAILED_TO_FETCH);
        return answer;
    }) as unknown as HostedGameFetch;

    test("arrive once and in order when a request or its answer is lost on the way", async () => {
        const games = gamesWith(), {link, heard, port} = await hosted(games, ANY_FREE_PORT, losing(games, {requests: 2, answers: 2})), player = await Player.joined(port);
        for (const value of [1, 2, 3]) link.send([playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([value]))]);
        expect(await waitUntil(() => player.messages.length >= 3)).toBe(true);
        link.send([playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([4]))]);
        expect(await waitUntil(() => player.messages.length >= 4)).toBe(true);
        expect([player.messages, heard.reasons]).toEqual([[[1], [2], [3], [4]], []]);
    });

    test("that can't be sent for too long end the game, with the reason", async () => {
        const games = gamesWith(), {link, heard, port} = await hosted(games, ANY_FREE_PORT, losing(games, {requests: Infinity, answers: 0}));
        link.send([playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([1]))]);
        expect([await waitUntil(() => heard.reasons.length > 0), await isFreed(port)]).toEqual([true, true]);
        expect(heard.reasons).toEqual([`${HOSTING_CONNECTION_LOST}: ${FAILED_TO_FETCH}`]);
    });

    test("need the id of a game that runs", async () => {
        const games = gamesWith(), {link} = await hosted(games), {id} = link.address, body = new Uint8Array(0);
        const deliver = (query: string) => games.deliver(new Request(`${ORIGIN}/?${query}`, {method: "POST", body}));
        for (const wrong of ["", "game=&batch=1", `game=${id.slice(1)}&batch=1`]) expect(await refusalOf(deliver(wrong))).toEqual([HTTP_NOT_FOUND, UNKNOWN_HOSTED_GAME]);
        for (const wrong of ["", "&batch=0", "&batch=1.5", "&batch=x"]) expect(await refusalOf(deliver(`game=${id}${wrong}`))).toEqual([HTTP_BAD_REQUEST, BATCH_NEEDED]);
        link.close();
        expect(await waitUntil(() => games.count === 0)).toBe(true);
        expect(await refusalOf(deliver(`game=${id}&batch=1`))).toEqual([HTTP_NOT_FOUND, UNKNOWN_HOSTED_GAME]);
    });

    test("of an unknown shape are refused and none of them sent", async () => {
        const games = gamesWith(), {link, port} = await hosted(games), player = await Player.joined(port);
        const good = playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([1])), bad = streamedFrame(new Uint8Array([99, 0, 0, 0, 0]));
        const body = new Uint8Array([...good, ...bad]);
        expect(await refusalOf(games.deliver(new Request(`${ORIGIN}/?game=${link.address.id}&batch=1`, {method: "POST", body})))).toEqual([HTTP_BAD_REQUEST, MALFORMED_PLAYER_FRAME]);
        link.send([playerFrame(PlayerFrameKind.Message, FIRST_PLAYER, new Uint8Array([2]))]);
        expect(await waitUntil(() => player.messages.length > 0)).toBe(true);
        expect(player.messages).toEqual([[2]]);
    });
});
