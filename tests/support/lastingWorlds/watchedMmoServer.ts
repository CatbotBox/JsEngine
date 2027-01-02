import {existsSync, renameSync, rmSync, writeFileSync} from "fs";
import {join} from "path";
import {startProject} from "../../../demo/mmo/generated/game";
import {ItemId} from "../../../demo/mmo/scripts/belongings/itemNames";
import {belongingsOf} from "../../../demo/mmo/scripts/belongings/ownBelongings";
import {takeBasicTool} from "../../../demo/mmo/scripts/crafting/tools";
import {Digger} from "../../../demo/mmo/scripts/diggers/diggerComponents";
import {ArrivalArea, LandGround} from "../../../demo/mmo/scripts/land/groundComponents";
import {BeforeTranslationSystemGroup, EntityQuery, NetworkRoles, System} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {itemKindsOf, Items} from "../../../src/engine/items";
import {GhostOwner} from "../../../src/engine/network";
import {TileMap} from "../../../src/engine/tileMaps";
import {LocalPosition} from "../../../src/engine/translation";
import {runHostedGameServer} from "../../../src/hosts/server";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {workSpotsOf} from "../mmoPlaces";

export const PROCESS_FILE = "world.pid";
export const MAP_FILE = "map.json";

export const CRAFT_FILE = "craft.now";
export const ITEMS_FILE = "items.json";
export const CRAFT_SCRAP = 100;

export const SOFT_ROCK = "softRock";
const BORDER_TILES = 3;
const HALF = 0.5;
const TICKS_BETWEEN_NOTES = 15;
const NOBODY = -1;
const HAMMER = "roughHammer";
const ROOM_TILES = [[-1, 0], [-2, 0], [-3, 0], [-1, -1], [-1, 1], [-2, -1], [-2, 1]] as const;

export interface SeenMap {
    readonly columns: number;
    readonly rows: number;
    readonly rock: readonly [column: number, row: number];
}

export interface SeenItems {
    readonly process: number;
    readonly differences: number;
    readonly copies: number;
}

export function watchedServerScript(notesFolder: string, build: string): string {
    return `require(${JSON.stringify(__filename)}).runWatchedMmo(${JSON.stringify(notesFolder)}); // ${build}`;
}

function rockBesideRoom(map: TileMap): readonly [number, number] {
    const {columns, rows} = map.extent, isOpen = (column: number, row: number): boolean => map.tileIn(column, row)?.solid === false;
    for (let row = BORDER_TILES; row < rows - BORDER_TILES; row++) for (let column = BORDER_TILES; column < columns - BORDER_TILES; column++) {
        if (map.tileIn(column, row)?.name === SOFT_ROCK && ROOM_TILES.every(([x, y]) => isOpen(column + x, row + y))) return [column, row];
    }
    throw new Error("the map has no soft rock beside open ground");
}

function arrivalBesideRock(notesFolder: string): new () => System {
    return class ArrivalBesideRockSystem extends System {
        protected override systemGroup() {
            return BeforeTranslationSystemGroup;
        }

        public onUpdate(): void {
            const map = onlyOne(this.world, [LandGround, TileMap], TileMap), area = onlyOne(this.world, [ArrivalArea, LocalPosition], ArrivalArea), place = onlyOne(this.world, [ArrivalArea, LocalPosition], LocalPosition);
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

function craftingWatch(notesFolder: string): new () => System {
    return class CraftingWatchSystem extends System {
        private readonly _people = this.createEntityQuery([Digger, GhostOwner, LocalPosition]);

        protected override systemGroup() {
            return BeforeTranslationSystemGroup;
        }

        public onUpdate(): void {
            const items = this.world.resources.tryGet(Items);
            if (items === undefined) return;
            if (this.world.time.tickCount % TICKS_BETWEEN_NOTES === 0) this.note(items);
            if (!existsSync(join(notesFolder, CRAFT_FILE))) return;
            rmSync(join(notesFolder, CRAFT_FILE));
            const {smelter} = workSpotsOf(this.world), kinds = itemKindsOf(this.world);
            let newest = NOBODY;
            this._people.stream({read: {owner: GhostOwner}}).consume(({owner}) => {
                newest = Math.max(newest, owner.connectionId);
            });
            this._people.stream({read: {owner: GhostOwner}, write: {position: LocalPosition}}, {includeEntity: true}).consume(({entity, owner, position}) => {
                if (owner.connectionId !== newest) return;
                position.x = smelter.x;
                position.y = smelter.y;
                const belongings = belongingsOf(this.world, entity)!, refusal = takeBasicTool(items, kinds, belongings, HAMMER) ?? items.make(belongings.bag, {kind: ItemId.Scrap, count: CRAFT_SCRAP});
                if (refusal !== undefined) throw new Error(refusal.text);
            });
        }

        private note(items: Items): void {
            const file = join(notesFolder, ITEMS_FILE);
            writeFileSync(`${file}.new`, JSON.stringify({process: process.pid, differences: items.differences().length, copies: items.copiedIds().length} satisfies SeenItems));
            renameSync(`${file}.new`, file);
        }
    };
}

function onlyOne<T>(world: World, types: readonly (new () => never)[] | readonly unknown[], wanted: new (...args: never[]) => T): T | undefined {
    const query = new EntityQuery(world, types as never), entity = query.firstEntity();
    query.dispose();
    return entity === undefined ? undefined : world.entityManager.getComponent(entity, wanted as never) as T | undefined;
}

export function runWatchedMmo(notesFolder: string): void {
    writeFileSync(join(notesFolder, PROCESS_FILE), String(process.pid));
    runHostedGameServer(nodePlatform(), {lanAddresses: () => []}, async (world, directory) => {
        world.createSystem(arrivalBesideRock(notesFolder));
        world.createSystem(craftingWatch(notesFolder));
        await startProject(world, {directory, networkRoles: NetworkRoles.Server, hostSchemas: [{kind: "otherBackendTypes", names: backendTypeNames()}]});
    });
}
