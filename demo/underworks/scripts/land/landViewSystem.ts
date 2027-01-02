import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Camera, RenderBounds} from "@jsengine/engine/rendering";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";
import {pieceAlong, TileMap, TileMapSpriteSystem} from "@jsengine/engine/tileMaps";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {LandLook} from "../../generated/resources";
import {LandGround} from "../land/groundComponents";
import {FollowCameraSystem} from "../diggers/followCameraSystem";
import {LandCrown, LandPiece, Overhead} from "./landComponents";
import {crownDepthAt, LandDepths} from "./landDepths";
import {LandPainter, OVERLAP_PX, PAINTED_TILES} from "./landPainter";
import {LandPlan} from "./landPlan";
import type {PlacedThing} from "./landPlan";

const PIECE_ENTITY_NAME = "land";
const CROWN_ENTITY_NAME = "crown";
const FEW_PIECES = 6;
const PIECES_PER_BUSY_TICK = 4;
const KEPT_BEYOND_PIECES = 1;
const MARGIN_TILES = 4;
const VERSIONS_PER_PIECE = 64;
const HALF = 0.5;
const FULL_TURN_RAD = 2 * Math.PI;
const UNKNOWN_VERSION = 0;

interface ShownPiece {
    readonly column: number;
    readonly row: number;
    readonly version: number;
    readonly entities: readonly Entity[];
}

interface PiecePlace {
    readonly column: number;
    readonly row: number;
    readonly distance: number;
}

interface ViewedPieces {
    readonly firstColumn: number;
    readonly lastColumn: number;
    readonly firstRow: number;
    readonly lastRow: number;
}

export class LandViewSystem extends System {
    private readonly _lands = this.createEntityQuery([LandGround, TileMap]);
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition]);
    private readonly _shown = new Map<string, ShownPiece>();
    private readonly _unpainted: PiecePlace[] = [];
    private readonly _outdated: PiecePlace[] = [];
    private _painter: LandPainter | undefined;
    private _paintedMap: TileMap | undefined;
    private _pixelsPerUnit = 1;
    private _tilePx = 1;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [FollowCameraSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(LandLook);
        this.requireAnyForUpdate(this._lands);
    }

    public onUpdate(): void {
        const map = this._lands.tryGetSingleton({map: TileMap})?.map as TileMap | undefined, camera = this._cameras.tryGetSingleton({position: LocalPosition})?.position;
        if (map?.tileSet?.image === undefined || camera === undefined) return;
        if (map !== this._paintedMap) this.startPainting(map, map.tileSet.tileWidthPx, map.tileSet.image.pixelsPerUnit);
        const view = this.piecesAround(camera.x, camera.y), unpainted = this._unpainted, outdated = this._outdated;
        unpainted.length = outdated.length = 0;
        for (let row = view.firstRow; row <= view.lastRow; row++) for (let column = view.firstColumn; column <= view.lastColumn; column++) {
            if (!this.isKnown(map, column, row)) continue;
            const shown = this._shown.get(`${column},${row}`), place = {column, row, distance: Math.hypot((column + HALF) * this.pieceUnits - camera.x, (row + HALF) * this.pieceUnits - camera.y)};
            if (shown === undefined) unpainted.push(place);
            else if (shown.version !== this.versionOf(map, column, row)) outdated.push(place);
        }
        const waiting = (unpainted.length > 0 ? unpainted : outdated).sort((a, b) => a.distance - b.distance);
        for (const {column, row} of waiting.slice(0, unpainted.length > FEW_PIECES ? PIECES_PER_BUSY_TICK : 1)) this.show(map, column, row);
        this.hideOutside(view);
    }

    private get pieceUnits(): number {
        return PAINTED_TILES * this._tilePx / this._pixelsPerUnit;
    }

    private startPainting(map: TileMap, tilePx: number, pixelsPerUnit: number): void {
        for (const piece of this._shown.values()) this.hide(piece);
        this._shown.clear();
        this._paintedMap = map;
        this._tilePx = tilePx;
        this._pixelsPerUnit = pixelsPerUnit;
        this._painter = new LandPainter(new LandPlan(this.world.resources.get(LandLook), map, tilePx), tilePx);
        const plainTiles = this.world.tryGetSystem(TileMapSpriteSystem);
        if (plainTiles !== undefined) plainTiles.enabled = false;
    }

    private piecesAround(x: number, y: number): ViewedPieces {
        const {seenUnits} = this.world.resources.get(LandLook), side = this.pieceUnits;
        return {firstColumn: Math.floor((x - seenUnits) / side), lastColumn: Math.floor((x + seenUnits) / side), firstRow: Math.floor((y - seenUnits) / side), lastRow: Math.floor((y + seenUnits) / side)};
    }

    private isKnown(map: TileMap, column: number, row: number): boolean {
        return map.pieceIn(pieceAlong(column * PAINTED_TILES), pieceAlong(row * PAINTED_TILES)) !== undefined;
    }

    private versionOf(map: TileMap, column: number, row: number): number {
        let latest = UNKNOWN_VERSION, known = 0;
        const firstColumn = pieceAlong(column * PAINTED_TILES - MARGIN_TILES), lastColumn = pieceAlong((column + 1) * PAINTED_TILES + MARGIN_TILES - 1), firstRow = pieceAlong(row * PAINTED_TILES - MARGIN_TILES), lastRow = pieceAlong((row + 1) * PAINTED_TILES + MARGIN_TILES - 1);
        for (let pieceRow = firstRow; pieceRow <= lastRow; pieceRow++) for (let pieceColumn = firstColumn; pieceColumn <= lastColumn; pieceColumn++) {
            const piece = map.pieceIn(pieceColumn, pieceRow);
            if (piece === undefined) continue;
            latest = Math.max(latest, piece.version);
            known++;
        }
        return latest * VERSIONS_PER_PIECE + known;
    }

    private show(map: TileMap, column: number, row: number): void {
        const key = `${column},${row}`, before = this._shown.get(key), {picture, highThings} = this._painter!.paint(column, row), buffer = commandBufferOf(this.world), halfSide = (PAINTED_TILES * this._tilePx + OVERLAP_PX) * HALF / this._pixelsPerUnit;
        const image = SpriteImage.fromPixels(picture.widthPx, picture.heightPx, picture.rgba, this._pixelsPerUnit);
        const land = buffer.createEntity(PIECE_ENTITY_NAME, [new LocalPosition(column * this.pieceUnits + halfSide, row * this.pieceUnits + halfSide, LandDepths.Land), new LocalToWorld(), new RenderBounds(), new Sprite(image), new LandPiece()]);
        this._shown.set(key, {column, row, version: this.versionOf(map, column, row), entities: [land, ...highThings.map(thing => this.growCrown(thing))]});
        if (before !== undefined) this.hide(before);
    }

    private growCrown({thing: {look}, xPx, yPx, chance}: PlacedThing): Entity {
        const image = look.high!, perUnit = this._pixelsPerUnit, crown = new LandCrown(), overhead = new Overhead(), x = xPx / perUnit, y = (yPx + look.highFootPx) / perUnit - image.heightUnits * HALF;
        crown.restingX = x;
        crown.wave = chance * FULL_TURN_RAD;
        crown.sways = look.sways;
        overhead.centreX = x;
        overhead.centreY = y;
        overhead.halfWidthUnits = image.widthUnits * HALF;
        overhead.halfHeightUnits = image.heightUnits * HALF;
        overhead.fadedOpacity = this.world.resources.get(LandLook).crownFade;
        return commandBufferOf(this.world).createEntity(CROWN_ENTITY_NAME, [new LocalPosition(x, y, crownDepthAt(yPx / perUnit)), new LocalToWorld(), new RenderBounds(), new Sprite(image), crown, overhead]);
    }

    private hideOutside({firstColumn, lastColumn, firstRow, lastRow}: ViewedPieces): void {
        for (const [key, piece] of this._shown) {
            const isNear = piece.column >= firstColumn - KEPT_BEYOND_PIECES && piece.column <= lastColumn + KEPT_BEYOND_PIECES && piece.row >= firstRow - KEPT_BEYOND_PIECES && piece.row <= lastRow + KEPT_BEYOND_PIECES;
            if (isNear) continue;
            this.hide(piece);
            this._shown.delete(key);
        }
    }

    private hide({entities}: ShownPiece): void {
        for (const entity of entities) commandBufferOf(this.world).destroyEntity(entity);
    }
}
