import {createSystems} from "../core";
import {hostRoomInGame, joinRoomInGame, NetworkRoom, NetworkRoomClient} from "../network/room";
import {ROOM_FULL} from "../network/room/networkRoom";
import {describe, expect, test} from "../testing/harness";
import {NetworkSessions} from "../testing/networkSessions";
import type {ClientSession, ServerSession} from "../testing/networkSessions";
import {coopSessionOf, CoopStage, endCoop, joinCoop, leaveCoop, takeCoopEnded} from "./coopSession";
import {coopSettingsOf} from "./coopSettings";
import {COOP_SYSTEMS} from "./coopSystems";

type Role = "player";

const VERSION = 1;
const PORT = 7777;
const SETTLE_MS = 100;
const ONE_MEMBER = 1;
const REFUSED_HEADING = "REFUSED";

function isText(value: unknown): value is string {
    return typeof value === "string";
}

class Lobby {
    public readonly sessions = new NetworkSessions();
    public readonly server: ServerSession = this.sessions.serverWorld();
    public readonly room = new NetworkRoom<string, Role>({version: VERSION, roles: {player: {defaultName: "Player"}}, noPresence: "", isPresence: isText, maxMembers: ONE_MEMBER});

    public constructor() {
        hostRoomInGame(this.server.server, this.room, () => ({role: "player"}));
    }

    public player(name: string): LobbyPlayer {
        return new LobbyPlayer(this, name);
    }

    public names(): string[] {
        return this.room.members.map(member => member.name);
    }
}

class LobbyPlayer {
    public readonly session: ClientSession;
    public readonly member: NetworkRoomClient<string, Role>;

    public constructor(private readonly lobby: Lobby, name: string) {
        this.session = lobby.sessions.clientWorld();
        createSystems(this.session.world, COOP_SYSTEMS);
        this.member = new NetworkRoomClient<string, Role>({version: VERSION, name, isPresence: isText, isRole: (value): value is Role => value === "player"}, {
            refused: message => endCoop(this.session.world, {heading: REFUSED_HEADING, message}),
        });
        joinRoomInGame(this.session.client, this.member);
    }

    public join(): void {
        joinCoop(this.session.world, {url: this.lobby.server.url, address: `gamebox:${PORT}`, port: PORT});
        this.lobby.sessions.run(SETTLE_MS);
    }
}

describe("a room in a co-op game", () => {
    test("joining and leaving the game joins and leaves its room, as often as the player likes", () => {
        const lobby = new Lobby(), ana = lobby.player("Ana");
        for (const _visit of ["first", "second"]) {
            ana.join();
            expect([coopSessionOf(ana.session.world).stage, lobby.names(), ana.member.joined]).toEqual([CoopStage.Connected, ["Ana"], true]);
            leaveCoop(ana.session.world);
            lobby.sessions.run(SETTLE_MS);
            expect([coopSessionOf(ana.session.world).stage, lobby.names(), ana.member.joined, takeCoopEnded(ana.session.world)]).toEqual([CoopStage.Idle, [], false, true]);
        }
    });

    test("a player the room refuses reads the room's reason, not that the host ended the session, and can join once there is a place", () => {
        const lobby = new Lobby(), ana = lobby.player("Ana"), ben = lobby.player("Ben");
        ana.join();
        ben.join();
        const session = coopSessionOf(ben.session.world);
        expect([session.stage, session.notice, takeCoopEnded(ben.session.world), lobby.names()]).toEqual([CoopStage.Idle, {heading: REFUSED_HEADING, message: ROOM_FULL}, true, ["Ana"]]);
        leaveCoop(ana.session.world);
        lobby.sessions.run(SETTLE_MS);
        ben.join();
        expect([session.stage, lobby.names()]).toEqual([CoopStage.Connected, ["Ben"]]);
    });

    test("a server that stops still ends the session with the co-op part's own notice", () => {
        const lobby = new Lobby(), ana = lobby.player("Ana");
        ana.join();
        lobby.server.server.close();
        lobby.sessions.run(SETTLE_MS);
        expect([coopSessionOf(ana.session.world).notice?.message, ana.member.joined]).toEqual([coopSettingsOf(ana.session.world).hostEnded, false]);
    });
});
