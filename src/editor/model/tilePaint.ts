import type {Entity} from "../../engine/core";
import {FARTHEST_TILE} from "../../engine/tileMaps/tilePiece";
import type {TilePlace} from "../../engine/tileMaps/tileSpans";
import type {EditorPaletteTile, EditorTileMapInfo, EditorViewInfo} from "../editorProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import {hasPerspectiveCamera} from "./entityTemplates";
import {pointOnViewPlane, screenPointOf} from "./viewProjection";
import type {OverlayScale, ScreenPoint} from "./viewProjection";

export type PaintMode = "brush" | "eraser" | "rectangle" | "fill";

export const PAINT_MODES: readonly PaintMode[] = ["brush", "eraser", "rectangle", "fill"];
export const SELECT_TILE_MAP_REASON = "Select an entity with a tile map that has a tile set to paint it";
export const PAINT_IN_2D_REASON = "Tile maps are painted in 2D scenes only";

const TILE_MAP_TYPE_NAME = "TileMap";
const TILE_SET_KEY = "tileSet";
const MAP_PLANE_DEPTH = 0;
const NO_TILES: readonly EditorPaletteTile[] = [];

export interface PaintedMap {
    readonly entity: Entity;
    readonly look: number;
}

export function paintProblem(workspace: EditorWorkspace): string | undefined {
    const {primary} = workspace, map = primary === undefined ? undefined : workspace.detailsOf(primary)?.components.find(({typeName}) => typeName === TILE_MAP_TYPE_NAME);
    if ((map?.fields[TILE_SET_KEY] ?? null) === null) return SELECT_TILE_MAP_REASON;
    return hasPerspectiveCamera(workspace.entities) ? PAINT_IN_2D_REASON : undefined;
}

export function paintableMapIn(info: EditorViewInfo | undefined, primary: Entity | undefined): EditorTileMapInfo | undefined {
    return info?.projection === "orthographic" ? info.tileMaps?.find(({entity}) => entity === primary) : undefined;
}

function tileAlong(distance: number, tileSize: number): number {
    return Math.max(-FARTHEST_TILE, Math.min(FARTHEST_TILE, Math.floor(distance / tileSize)));
}

export function tilePlaceAt(map: EditorTileMapInfo, info: EditorViewInfo, scale: OverlayScale, point: ScreenPoint): TilePlace {
    const [x, y] = pointOnViewPlane(info, screenPointOf(scale, point), MAP_PLANE_DEPTH);
    return {column: tileAlong(x - map.left, map.tileWidth), row: tileAlong(y - map.top, map.tileHeight)};
}

export class TilePaint {
    private _mode: PaintMode = "brush";
    private _letter: string | undefined;
    private _tiles: readonly EditorPaletteTile[] = NO_TILES;
    private _shownMap: PaintedMap | undefined;

    public constructor(private readonly workspace: EditorWorkspace) {
    }

    public get mode(): PaintMode {
        return this._mode;
    }

    public get letter(): string | undefined {
        return this._letter;
    }

    public get tiles(): readonly EditorPaletteTile[] {
        return this._tiles;
    }

    public get tileName(): string {
        return this._tiles.find(({letter}) => letter === this._letter)?.name ?? "";
    }

    public setMode(mode: PaintMode): void {
        if (this._mode === mode) return;
        this._mode = mode;
        this.workspace.emit("state");
    }

    public choose(letter: string): void {
        this._letter = letter;
        if (this._mode === "eraser") this._mode = "brush";
        this.workspace.emit("state");
    }

    public follow(map: PaintedMap | undefined): void {
        if (map === undefined || (map.entity === this._shownMap?.entity && map.look === this._shownMap.look)) return;
        const followed = this._shownMap = {entity: map.entity, look: map.look};
        this.workspace.request({op: "getTilePalette", entity: map.entity}).then(({tiles}) => {
            if (this._shownMap === followed) this.show(tiles);
        }, error => {
            if (this._shownMap === followed) this._shownMap = undefined;
            this.workspace.reportError(error);
        });
    }

    public forget(): void {
        this._shownMap = undefined;
        this._tiles = NO_TILES;
    }

    private show(tiles: readonly EditorPaletteTile[]): void {
        this._tiles = tiles;
        if (!tiles.some(({letter}) => letter === this._letter)) this._letter = tiles[0]?.letter;
        this.workspace.emit("state");
    }
}
