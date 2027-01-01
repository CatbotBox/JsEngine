import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {untrackedComponentOf} from "../../engine/scene";
import {TileMap} from "../../engine/tileMaps/tileMap";
import {paintTiles} from "../../engine/tileMaps/tilePainting";
import {sampleCellOf, TilePictures} from "../../engine/tileMaps/tilePictures";
import {tileMapBounds, tileRectangleOf} from "../../engine/tileMaps/tileRectangle";
import {connectedTiles} from "../../engine/tileMaps/tileSpans";
import type {TileKind, TileSet} from "../../engine/tileMaps/tileSet";
import type {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import type {ConnectedTilesResult, EditorTileMapInfo, EditorVec3, GetConnectedTilesRequest, PaintTilesRequest, PaintTilesResult, TilePaletteResult} from "../editorProtocol";
import {requireSceneEntity} from "./entityInspection";

const TILE_MAP_TYPE = ComponentType.of(TileMap);
const FIRST_LOOK = 1;

interface TileSetLook {
    readonly tiles: readonly TileKind[];
    readonly image: SpriteImage | undefined;
    readonly number: number;
}

export interface EditorMapBounds {
    readonly min: EditorVec3;
    readonly max: EditorVec3;
}

function requireTileMap(world: World, entity: Entity): TileMap {
    const map = tileMapOn(world, requireSceneEntity(world, entity));
    if (map === undefined) throw new Error(`Entity ${entity} has no TileMap`);
    return map;
}

export function tileMapOn(world: World, entity: Entity): TileMap | undefined {
    return untrackedComponentOf<TileMap>(world, entity, TILE_MAP_TYPE);
}

export function tileMapBoundsAt(map: TileMap, [x, y, z]: EditorVec3): EditorMapBounds | undefined {
    const {xMin, yMin, xMax, yMax} = tileMapBounds(map, x, y);
    return xMax > xMin && yMax > yMin ? {min: [xMin, yMin, z], max: [xMax, yMax, z]} : undefined;
}

export function hasTileAt(map: TileMap, [x, y]: EditorVec3, worldX: number, worldY: number): boolean {
    const {tileSet} = map;
    return tileSet !== undefined && map.tileAt(map.cellIn(Math.floor((worldX - x) / tileSet.tileWidthUnits), Math.floor((worldY - y) / tileSet.tileHeightUnits))) !== undefined;
}

export function paintTileMap(world: World, {entity, runs, size, mostReplaced}: PaintTilesRequest): PaintTilesResult {
    requireTileMap(world, entity);
    return paintTiles(world.entityManager.getComponent<TileMap>(entity, TileMap)!, runs, {size, mostReplaced});
}

export function connectedTilesIn(world: World, {entity, column, row}: GetConnectedTilesRequest): ConnectedTilesResult {
    const map = requireTileMap(world, entity);
    return {letter: map.letterAt(map.cellIn(column, row)), spans: connectedTiles(map, {column, row})};
}

export function tilePaletteOf(world: World, entity: Entity): TilePaletteResult {
    const {tileSet} = requireTileMap(world, entity), image = tileSet?.image;
    if (tileSet === undefined) return {tiles: []};
    const pictures = image === undefined ? undefined : new TilePictures(tileSet, image);
    return {
        tiles: tileSet.tiles.map(kind => {
            const picture = pictures?.pictureOf(sampleCellOf(kind));
            return {letter: kind.letter, name: kind.name, ...picture === undefined ? {} : {picture: {width: picture.sizeX, height: picture.sizeY, rgba: picture.rgba}}};
        }),
    };
}

export class EditorTileMaps {
    private readonly _looks = new WeakMap<TileSet, TileSetLook>();
    private _nextLook = FIRST_LOOK;

    public constructor(private readonly world: World) {
    }

    public infoOf(entity: Entity, [left, top]: EditorVec3): EditorTileMapInfo | undefined {
        const map = tileMapOn(this.world, entity), tileSet = map?.tileSet;
        if (map === undefined || tileSet === undefined) return undefined;
        return {entity, left, top, tileWidth: tileSet.tileWidthUnits, tileHeight: tileSet.tileHeightUnits, size: tileRectangleOf(map), look: this.lookOf(tileSet)};
    }

    private lookOf(tileSet: TileSet): number {
        const {tiles, image} = tileSet, known = this._looks.get(tileSet);
        if (known !== undefined && known.tiles === tiles && known.image === image) return known.number;
        const number = this._nextLook++;
        this._looks.set(tileSet, {tiles, image, number});
        return number;
    }
}
