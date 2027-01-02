import type {World} from "../../core/world";
import {NetworkClient, NetworkClientState} from "../../network/networkClient";
import {NetworkServer} from "../../network/networkServer";
import {PredictionTick} from "../../network/predictionTick";
import type {TileMap} from "../tileMap";
import {EMPTY_LETTER} from "../tilePiece";
import {EVERY_TILE_KNOWN} from "../tileSlide";
import type {TileKnowledge} from "../tileSlide";
import {ClientTileMaps} from "./clientTileMaps";
import type {RefusedTile} from "./clientTileMap";
import {ServerTileMaps} from "./serverTileMaps";

const ONE_TILE = 1;
const NO_REFUSED_TILES: readonly RefusedTile[] = [];
const NOTHING_KNOWN: TileKnowledge = {isKnown: () => false};

function isJoined(world: World): boolean {
    return world.resources.tryGet(NetworkClient)?.state === NetworkClientState.Connected;
}

export function tilesKnownTo(world: World, map: TileMap, connectionId: number): TileKnowledge | undefined {
    const {resources} = world;
    if (isJoined(world)) return resources.tryGet(ClientTileMaps)?.ofMap(map);
    const connection = resources.tryGet(NetworkServer)?.connectionWithId(connectionId);
    if (connection === undefined) return EVERY_TILE_KNOWN;
    const maps = resources.tryGet(ServerTileMaps);
    return maps === undefined ? NOTHING_KNOWN : maps.knowledgeOf(map, connection);
}

export function putTile(world: World, map: TileMap, column: number, row: number, tileOrNoneForEmpty: string | undefined): void {
    const letter = tileOrNoneForEmpty === undefined ? EMPTY_LETTER : map.tileSet?.kindNamed(tileOrNoneForEmpty)?.letter;
    if (letter === undefined) throw new Error(`putTile: the tile set of this map has no tile "${tileOrNoneForEmpty}"`);
    const online = isJoined(world) ? world.resources.tryGet(ClientTileMaps)?.ofMap(map) : undefined;
    if (online === undefined) map.putRun(column, row, ONE_TILE, letter);
    else online.predict(world.resources.getOrCreate(PredictionTick).tick, column, row, letter);
}

export function refusedTilesIn(world: World): readonly RefusedTile[] {
    return world.resources.tryGet(ClientTileMaps)?.refused ?? NO_REFUSED_TILES;
}
