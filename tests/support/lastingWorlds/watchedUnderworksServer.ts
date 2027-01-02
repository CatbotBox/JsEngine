import {writeFileSync} from "fs";
import {join} from "path";
import {startProject} from "../../../demo/underworks/generated/game";
import {ArrivalArea, CaveGround} from "../../../demo/underworks/scripts/cave/caveComponents";
import {BeforeTranslationSystemGroup, EntityQuery, NetworkRoles, System} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {CANNOT_BE_CLEARED, TileMap} from "../../../src/engine/tileMaps";
import {LocalPosition} from "../../../src/engine/translation";
import {runHostedGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";

export const PROCESS_FILE = "world.pid";
export const MAP_FILE = "map.json";

const BORDER_TILES = 3;
const HALF = 0.5;
const ROOM_TILES = [[-1, 0], [-2, 0], [-3, 0], [-1, -1], [-1, 1], [-2, -1], [-2, 1]] as const;

export interface SeenMap {
    readonly columns: number;
    readonly rows: number;
    readonly rock: readonly [column: number, row: number];
}

export function watchedServerScript(notesFolder: string, build: string): string {
    return `require(${JSON.stringify(__filename)}).runWatchedUnderworks(${JSON.stringify(notesFolder)}); // ${build}`;
}

function rockBesideRoom(map: TileMap): readonly [number, number] {
    const {columns, rows} = map.extent, isOpen = (column: number, row: number): boolean => map.tileIn(column, row)?.solid === false;
    for (let row = BORDER_TILES; row < rows - BORDER_TILES; row++) for (let column = BORDER_TILES; column < columns - BORDER_TILES; column++) {
        const clearsTo = map.tileIn(column, row)?.clearsTo ?? CANNOT_BE_CLEARED;
        if (clearsTo !== CANNOT_BE_CLEARED && ROOM_TILES.every(([x, y]) => isOpen(column + x, row + y))) return [column, row];
    }
    throw new Error("the map has no rock beside open ground");
}

function arrivalBesideRock(notesFolder: string): new () => System {
    return class ArrivalBesideRockSystem extends System {
        protected override systemGroup() {
            return BeforeTranslationSystemGroup;
        }

        public onUpdate(): void {
            const map = onlyOne(this.world, [CaveGround, TileMap], TileMap), area = onlyOne(this.world, [ArrivalArea, LocalPosition], ArrivalArea), place = onlyOne(this.world, [ArrivalArea, LocalPosition], LocalPosition);
            if (map === undefined || area === undefined || place === undefined) return;
            const {columns, rows} = map.extent, rock = rockBesideRoom(map), tileUnits = map.tileSet!.tileWidthUnits;
            area.halfWidthUnits = area.halfHeightUnits = 0;
            place.x = (rock[0] - HALF) * tileUnits;
            place.y = (rock[1] + HALF) * tileUnits;
            writeFileSync(join(notesFolder, MAP_FILE), JSON.stringify({columns, rows, rock} satisfies SeenMap));
            this.enabled = false;
        }
    };
}

function onlyOne<T>(world: World, types: readonly (new () => never)[] | readonly unknown[], wanted: new (...args: never[]) => T): T | undefined {
    const query = new EntityQuery(world, types as never), entity = query.firstEntity();
    query.dispose();
    return entity === undefined ? undefined : world.entityManager.getComponent(entity, wanted as never) as T | undefined;
}

export function runWatchedUnderworks(notesFolder: string): void {
    writeFileSync(join(notesFolder, PROCESS_FILE), String(process.pid));
    runHostedGameServer(nodePlatform(), {lanAddresses: () => []}, async (world, directory) => {
        world.createSystem(arrivalBesideRock(notesFolder));
        await startProject(world, {directory, networkRoles: NetworkRoles.Server, hostSchemas: [{kind: "otherBackendTypes", names: backendTypeNames()}]});
    });
}
