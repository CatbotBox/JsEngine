import type {EntityQuery} from "../core/entityQuery";
import type {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {Sprite} from "../rendering/2d/sprite";
import type {CrowdPainter, CrowdSource, CrowdSprite} from "../rendering/2d/spriteCrowd";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {WorldViewRect} from "../rendering/screenUnits";
import {LocalToWorld} from "../translation/localToWorld";
import {CHUNK_TILES, TileMap} from "./tileMap";
import {TilePictures} from "./tilePictures";
import type {ChunkPicture} from "./tilePictures";
import type {TileKind, TileSet} from "./tileSet";

const ONE_PX = 1;
const FRAMES_KEPT_UNSEEN = 300;
const MAP_ROWS = {read: {map: TileMap, localToWorld: LocalToWorld}};

class TileSprite extends Sprite implements CrowdSprite {
    public widthPx = 0;
    public heightPx = 0;
}

interface ShownChunk {
    readonly picture: ChunkPicture;
    readonly sprite: TileSprite;
    seenFrame: number;
}

class ShownMap {
    public readonly chunks = new Map<number, ShownChunk>();
    public readonly tileSprites: TileSprite[] = [];

    public constructor(private readonly tileSet: TileSet, private readonly tiles: readonly TileKind[], public readonly pictures: TilePictures) {
    }

    public shows(tileSet: TileSet): boolean {
        return tileSet === this.tileSet && tileSet.tiles === this.tiles && tileSet.image === this.pictures.sheet;
    }
}

export class TileMapPainter implements CrowdSource {
    private readonly _shown = new WeakMap<TileMap, ShownMap>();
    private _painter!: CrowdPainter;
    private _view!: WorldViewRect;
    private _tileSpritesUsed = 0;
    private _playedMs = 0;

    public constructor(private readonly world: World, private readonly maps: Pick<EntityQuery, "stream">) {
    }

    public play(milliseconds: number): void {
        this._playedMs += milliseconds;
    }

    public paintInto(painter: CrowdPainter, view: WorldViewRect): void {
        this._painter = painter;
        this._view = view;
        this.maps.stream(MAP_ROWS).forEach(({map: shownMap, localToWorld: {position}}) => {
            const map = shownMap as TileMap, {tileSet} = map;
            if (tileSet?.image === undefined) return;
            const left = Vec.x(position) + map.firstColumn * tileSet.tileWidthUnits, top = Vec.y(position) + map.firstRow * tileSet.tileHeightUnits;
            this.paintMap(map, tileSet, tileSet.image, left - view.xMin, top - view.yMin, Vec.z(position));
        });
    }

    private paintMap(map: TileMap, tileSet: TileSet, image: SpriteImage, left: number, top: number, depth: number): void {
        let shown = this._shown.get(map);
        if (shown === undefined || !shown.shows(tileSet)) this._shown.set(map, shown = new ShownMap(tileSet, tileSet.tiles, new TilePictures(tileSet, image)));
        const chunkWidth = tileSet.tileWidthUnits * CHUNK_TILES, chunkHeight = tileSet.tileHeightUnits * CHUNK_TILES, view = this._view;
        const lastColumn = Math.min(map.chunkColumns - 1, Math.floor((view.widthUnits - left) / chunkWidth)), lastRow = Math.min(map.chunkRows - 1, Math.floor((view.heightUnits - top) / chunkHeight));
        this._tileSpritesUsed = 0;
        for (let row = Math.max(0, Math.floor(-top / chunkHeight)); row <= lastRow; row++) {
            for (let column = Math.max(0, Math.floor(-left / chunkWidth)); column <= lastColumn; column++) {
                const {picture, sprite} = this.chunkIn(map, shown, column, row);
                this.paint(sprite, picture.image, left + column * chunkWidth, top + row * chunkHeight, depth);
                for (const {column: tileColumn, row: tileRow, kind, firstCell} of picture.animated) {
                    const frame = Math.floor(this._playedMs / kind.frameMs) % kind.frames;
                    this.paint(this.nextTileSprite(shown), shown.pictures.pictureOf(firstCell + frame), left + tileColumn * tileSet.tileWidthUnits, top + tileRow * tileSet.tileHeightUnits, depth);
                }
            }
        }
        this.forgetUnseen(shown);
    }

    private chunkIn(map: TileMap, shown: ShownMap, column: number, row: number): ShownChunk {
        const index = row * map.chunkColumns + column, seenFrame = this.world.time.frameCount;
        let chunk = shown.chunks.get(index);
        if (chunk === undefined || chunk.picture.version !== map.chunkVersion(index)) {
            chunk = {picture: shown.pictures.chunkOf(map, column, row), sprite: new TileSprite(), seenFrame};
            shown.chunks.set(index, chunk);
        }
        chunk.seenFrame = seenFrame;
        return chunk;
    }

    private nextTileSprite({tileSprites}: ShownMap): TileSprite {
        return tileSprites[this._tileSpritesUsed++] ??= new TileSprite();
    }

    private paint(sprite: TileSprite, image: SpriteImage | undefined, x: number, y: number, depth: number): void {
        if (image === undefined) return;
        const unitPx = this._painter.unitPx ?? ONE_PX;
        sprite.image = image;
        sprite.widthPx = Math.floor((x + image.widthUnits) * unitPx) - Math.floor(x * unitPx);
        sprite.heightPx = Math.floor((y + image.heightUnits) * unitPx) - Math.floor(y * unitPx);
        this._painter.drawObject(sprite, x, y, depth);
    }

    private forgetUnseen({chunks}: ShownMap): void {
        const oldest = this.world.time.frameCount - FRAMES_KEPT_UNSEEN;
        for (const [index, {seenFrame}] of chunks) if (seenFrame < oldest) chunks.delete(index);
    }
}
