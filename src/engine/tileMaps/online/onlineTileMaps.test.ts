import {createSystems, NetworkRoles} from "../../core";
import type {Entity, World} from "../../core";
import {NetworkClientState} from "../../network/networkClient";
import type {NetworkClient} from "../../network/networkClient";
import {relevancyExitRadiusOf} from "../../network/ghostRelevancy";
import {DEFAULT_NETWORK_LINK_SETTINGS} from "../../network/networkLink";
import {NetworkViewpoint} from "../../network/networkViewpoint";
import {consoleMessagesDuring} from "../../testing/consoleCapture";
import {Dice} from "../../testing/dice";
import {describe, expect, test} from "../../testing/harness";
import {NetworkSessions} from "../../testing/networkSessions";
import {LocalPosition} from "../../translation/localPosition";
import {LocalToWorld} from "../../translation/localToWorld";
import {LocalToWorldSystem} from "../../translation/localToWorldSystem";
import {tileArea} from "../tileArea";
import {TileMap} from "../tileMap";
import {TileMapSystem} from "../tileMapSystem";
import {cellOf, columnOfCell, EMPTY_LETTER, EMPTY_LETTERS, PIECE_TILES, rowOfCell} from "../tilePiece";
import {TileKind, TileSet} from "../tileSet";
import {NetworkTileMap} from "./networkTileMap";
import {NETWORK_TILE_MAP_SYSTEMS} from "./networkTileMapSystems";
import {TilePieceReader} from "./tilePieceCodec";
import type {TilePieceSink} from "./tilePieceCodec";
import {TileReach} from "./tileReach";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const TICKS = 600;
const SETTLE_TICKS = 400;
const TICK_MS = 1000 / 60;
const FIRST_CLIENTS = 3;
const MOST_CLIENTS = 6;
const MAP_TILES = 90;
const LETTERS = "#r~cW";
const RADII = [6, 20, 40];
const BUDGETS = [1, 60, 400, 2000];
const MOST_CHANGES_PER_TICK = 6;
const TINY_MESSAGE_BYTES = 70;
const TINY_MESSAGES_CHANCE = 0.04;
const LIMIT_PROBLEM = "TilePieceSendSystem: ";
const LOSSY_CONDITIONS = {oneWayLatencyMs: 60, jitterMs: 40, lossFraction: 0.1, retransmitDelayMs: 200};
const TEST_TIMEOUT_MS = 60_000;

interface ServerMoment {
    readonly pieces: ReadonlyMap<number, string>;
    readonly viewpoints: ReadonlyMap<number, {readonly x: number, readonly y: number}>;
    readonly radiusUnits: number;
    readonly map: TileMap;
}

function tileSetOf(): TileSet {
    return Object.assign(new TileSet(), {tiles: [...LETTERS].map(letter => Object.assign(new TileKind(), {letter, name: letter, solid: letter === "#"}))});
}

function textOf(map: TileMap): Map<number, string> {
    return new Map([...map.pieces].map(({column, row, letters}) => [cellOf(column, row), letters.join("")]));
}

class WatchedClient {
    public whole = 0;
    public changes = 0;
    public forgotten = 0;
    public readonly held = new Map<number, string[]>();
    private readonly _reader = new TilePieceReader();
    private readonly _reach = new TileReach();
    private _viewing = 0;

    public constructor(public readonly world: World, public readonly client: NetworkClient, public readonly map: TileMap, private readonly _momentAt: (tick: number) => ServerMoment) {
    }

    public check(): void {
        for (const body of this.client.receivedTilePieces) this.checkMessage(body);
        if (this.client.state !== NetworkClientState.Connected) return;
        const shown = textOf(this.map), held = new Map([...this.held].map(([key, letters]) => [key, letters.join("")]));
        expect([...shown].sort(([a], [b]) => a - b)).toEqual([...held].sort(([a], [b]) => a - b));
    }

    private checkMessage(body: Uint8Array): void {
        const tick = this._reader.tickOf(body), {pieces, viewpoints, radiusUnits, map} = this._momentAt(tick), viewpoint = viewpoints.get(this.client.connectionId)!, {held} = this;
        const letterOf = (tile: number): string => tile === 0 ? EMPTY_LETTER : LETTERS[tile - 1], truthOf = (key: number): string => pieces.get(key) ?? EMPTY_LETTERS.join("");
        this._reach.look(map, viewpoint.x, viewpoint.y, radiusUnits);
        const sink: TilePieceSink = {
            map: (_, viewing) => {
                if (viewing !== this._viewing) held.clear();
                this._viewing = viewing;
            },
            forgotten: (column, row) => {
                this.forgotten++;
                expect(this._reach.distanceTo(column, row)).toBeGreaterThan(relevancyExitRadiusOf(radiusUnits));
                expect(held.delete(cellOf(column, row))).toBe(true);
            },
            whole: (column, row, tiles) => {
                const key = cellOf(column, row), letters = Array.from(tiles, letterOf);
                this.whole++;
                expect(this._reach.distanceTo(column, row) <= (held.has(key) ? relevancyExitRadiusOf(radiusUnits) : radiusUnits)).toBe(true);
                expect(letters.join("")).toBe(truthOf(key));
                held.set(key, letters);
            },
            changed: (column, row, tiles) => {
                const key = cellOf(column, row), letters = held.get(key)!;
                this.changes++;
                expect(this._reach.distanceTo(column, row)).not.toBeGreaterThan(relevancyExitRadiusOf(radiusUnits));
                for (const {index, tile} of tiles) letters[index] = letterOf(tile);
                expect(letters.join("")).toBe(truthOf(key));
            },
        };
        this._reader.read(body, sink);
    }
}

class RandomMine {
    public readonly clients: WatchedClient[] = [];
    public readonly everyClient: WatchedClient[] = [];
    private readonly _dice: Dice;
    private readonly _sessions = new NetworkSessions();
    private readonly _link = {...DEFAULT_NETWORK_LINK_SETTINGS};
    private readonly _server;
    private readonly _moments = new Map<number, ServerMoment>();
    private readonly _viewpoints = new Map<number, Entity>();
    private _mapEntity!: Entity;
    private _map!: TileMap;
    private _settings!: NetworkTileMap;

    public constructor(seed: number) {
        this._dice = new Dice(seed);
        if (seed % 3 !== 0) this._sessions.network.conditions = LOSSY_CONDITIONS;
        this._server = this._sessions.serverWorld(this._link);
        createSystems(this._server.world, [LocalToWorldSystem, TileMapSystem, ...NETWORK_TILE_MAP_SYSTEMS], NetworkRoles.Server);
        this.replaceMap();
        for (let count = 0; count < FIRST_CLIENTS; count++) this.join();
    }

    public run(ticks: number, act: () => void): void {
        for (let tick = 0; tick < ticks; tick++) {
            act();
            this.tick();
        }
    }

    public readonly act = (): void => {
        this._link.maxMessageBytes = this._dice.chance(TINY_MESSAGES_CHANCE) ? TINY_MESSAGE_BYTES : DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
        for (let left = this._dice.upTo(MOST_CHANGES_PER_TICK); left > 0; left--) this._dice.pick(this._choices)();
    };

    public readonly rest = (): void => {
        this._link.maxMessageBytes = DEFAULT_NETWORK_LINK_SETTINGS.maxMessageBytes;
    };

    public expectEveryoneComplete(): void {
        const reach = new TileReach(), truth = textOf(this._map), empty = EMPTY_LETTERS.join("");
        for (const {client, held} of this.clients) {
            const {x, y} = this.placeOf(this._viewpoints.get(client.connectionId)!);
            reach.look(this._map, x, y, this._settings.radiusUnits);
            for (const {column, row} of reach.within()) expect(held.has(cellOf(column, row))).toBe(true);
            for (const [key, letters] of held) {
                expect(reach.isLeftBehind(columnOfCell(key), rowOfCell(key))).toBe(false);
                expect(letters.join("")).toBe(truth.get(key) ?? empty);
            }
        }
    }

    private readonly _choices: readonly (() => void)[] = [
        ...new Array<() => void>(12).fill(() => this._map.setTile(this._map.cellIn(this.tile(), this.tile()), this.tileName())),
        ...new Array<() => void>(2).fill(() => this._map.putRun(this.tile(), this.tile(), this._dice.upTo(MAP_TILES), this._dice.pick([...LETTERS, EMPTY_LETTER]))),
        ...new Array<() => void>(6).fill(() => this.walk()),
        () => this.changeSettings(),
        () => this.joinOrLeave(),
        () => this.takePieceAway(),
        () => {
            if (this._dice.chance(0.1)) this.replaceMap();
        },
    ];

    private get entities() {
        return this._server.world.entityManager;
    }

    private tick(): void {
        this._sessions.network.advance(TICK_MS);
        const {world, server} = this._server;
        world.step(TICK_MS);
        this._moments.set(world.time.tickCount, {
            pieces: textOf(this._map),
            viewpoints: new Map([...this._viewpoints].map(([id, entity]) => [id, this.placeOf(entity)])),
            radiusUnits: this._settings.radiusUnits,
            map: this._map,
        });
        for (const {id, entity} of server.connections) if (!this._viewpoints.has(id) && this.entities.exists(entity)) this.watch(id, entity);
        for (const client of this.clients) {
            client.world.step(TICK_MS);
            client.check();
        }
    }

    private placeOf(entity: Entity): {readonly x: number, readonly y: number} {
        const {x, y} = this.entities.getComponent<LocalPosition>(entity, LocalPosition)!;
        return {x, y};
    }

    private tile(): number {
        return this._dice.signedUpTo(MAP_TILES / 2);
    }

    private tileName(): string | undefined {
        return this._dice.chance(0.2) ? undefined : this._dice.pick([...LETTERS]);
    }

    private replaceMap(): void {
        if (this._map !== undefined) this.entities.destroyEntity(this._mapEntity);
        const rows = Array.from({length: MAP_TILES}, () => Array.from({length: MAP_TILES}, () => this._dice.chance(0.7) ? "#" : this._dice.pick([...LETTERS, EMPTY_LETTER])).join(""));
        this._map = Object.assign(new TileMap(), {tileSet: tileSetOf(), areas: [tileArea(rows, -MAP_TILES / 2, -MAP_TILES / 2)]});
        this._settings = Object.assign(new NetworkTileMap(), {radiusUnits: this._dice.pick(RADII), bytesPerSnapshot: this._dice.pick(BUDGETS)});
        this._mapEntity = this.entities.createEntity("map", [this._map, this._settings, new LocalPosition(), new LocalToWorld()]);
    }

    private takePieceAway(): void {
        const pieces = [...this._map.pieces];
        if (pieces.length === 0) return;
        const {column, row} = this._dice.pick(pieces);
        this._map.removePiece(column, row);
    }

    private changeSettings(): void {
        this._settings.radiusUnits = this._dice.pick(RADII);
        this._settings.bytesPerSnapshot = this._dice.pick(BUDGETS);
    }

    private watch(id: number, connection: Entity): void {
        const viewpoint = this.entities.createEntity("viewpoint", [new LocalPosition(this.tile(), this.tile(), 0), new LocalToWorld()]);
        this._viewpoints.set(id, viewpoint);
        this.entities.addComponent(connection, new NetworkViewpoint(viewpoint));
    }

    private walk(): void {
        const viewpoints = [...this._viewpoints.values()];
        if (viewpoints.length === 0) return;
        const position = this.entities.getComponent<LocalPosition>(this._dice.pick(viewpoints), LocalPosition)!, goesFar = this._dice.chance(0.05);
        position.x = goesFar ? this.tile() : position.x + this._dice.signedUpTo(8) / 4;
        position.y = goesFar ? this.tile() : position.y + this._dice.signedUpTo(8) / 4;
    }

    private joinOrLeave(): void {
        if (this.clients.length < MOST_CLIENTS && this._dice.chance(0.6)) this.join();
        else if (this.clients.length > 1) this.leave(this.clients.splice(this._dice.below(this.clients.length), 1)[0]);
    }

    private leave({client, world}: WatchedClient): void {
        client.disconnect();
        world.step(TICK_MS);
    }

    private join(): void {
        const {world, client} = this._sessions.clientWorld(), map = Object.assign(new TileMap(), {tileSet: tileSetOf()});
        createSystems(world, [LocalToWorldSystem, TileMapSystem, ...NETWORK_TILE_MAP_SYSTEMS], NetworkRoles.Client);
        world.entityManager.createEntity("map", [map, new NetworkTileMap(), new LocalPosition(), new LocalToWorld()]);
        client.connect(this._server.url);
        const watched = new WatchedClient(world, client, map, tick => this._moments.get(tick)!);
        this.clients.push(watched);
        this.everyClient.push(watched);
    }
}

function sumOf(clients: readonly WatchedClient[], count: (client: WatchedClient) => number): number {
    return clients.reduce((sum, client) => sum + count(client), 0);
}

describe("a tile map for many clients", () => {
    for (const seed of SEEDS) {
        test(`seed ${seed}: every message holds only what its client may see, as the server had it then, and in the end nobody misses anything`, () => {
            const mine = new RandomMine(seed);
            const errors = consoleMessagesDuring("error", () => {
                mine.run(TICKS, mine.act);
                mine.run(SETTLE_TICKS, mine.rest);
            });
            expect(errors.filter(error => !error.startsWith(LIMIT_PROBLEM))).toEqual([]);
            expect(mine.clients.every(({client}) => client.state === NetworkClientState.Connected)).toBe(true);
            mine.expectEveryoneComplete();
            expect(sumOf(mine.everyClient, ({whole}) => whole)).toBeGreaterThan(TICKS / 10);
            expect(sumOf(mine.everyClient, ({changes}) => changes)).toBeGreaterThan(TICKS / 3);
            expect(sumOf(mine.everyClient, ({forgotten}) => forgotten)).toBeGreaterThan(0);
        }, TEST_TIMEOUT_MS);
    }
});
