import type {EntityQuery} from "../core/entityQuery";
import type {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {Sprite} from "../rendering/2d/sprite";
import type {CrowdPainter, CrowdSource, CrowdSprite} from "../rendering/2d/spriteCrowd";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {WorldViewRect} from "../rendering/screenUnits";
import {LocalToWorld} from "../translation/localToWorld";
import {TileMap} from "./tileMap";
import {PIECE_TILES} from "./tilePiece";
import type {TilePiece} from "./tilePiece";
import {TilePictures} from "./tilePictures";
import type {PiecePicture} from "./tilePictures";
import type {TileKind, TileSet} from "./tileSet";

const ONE_PX = 1;
const FRAMES_KEPT_UNSEEN = 300;
const MAP_ROWS = {read: {map: TileMap, localToWorld: LocalToWorld}};

class TileSprite extends Sprite implements CrowdSprite {
    public widthPx = 0;
    public heightPx = 0;
}

interface ShownPiece {
    readonly picture: PiecePicture;
    readonly sprite: TileSprite;
    seenFrame: number;
}

class ShownMap {
    public readonly pieces = new Map<TilePiece, ShownPiece>();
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
            this.paintMap(map, tileSet, tileSet.image, Vec.x(position) - view.xMin, Vec.y(position) - view.yMin, Vec.z(position));
        });
    }

    private paintMap(map: TileMap, tileSet: TileSet, image: SpriteImage, left: number, top: number, depth: number): void {
        let shown = this._shown.get(map);
        if (shown === undefined || !shown.shows(tileSet)) this._shown.set(map, shown = new ShownMap(tileSet, tileSet.tiles, new TilePictures(tileSet, image)));
        const pieceWidth = tileSet.tileWidthUnits * PIECE_TILES, pieceHeight = tileSet.tileHeightUnits * PIECE_TILES;
        this._tileSpritesUsed = 0;
        for (const piece of this.piecesInView(map, left, top, pieceWidth, pieceHeight)) {
            const {picture, sprite} = this.shownPiece(map, shown, piece);
            this.paint(sprite, picture.image, left + piece.column * pieceWidth, top + piece.row * pieceHeight, depth);
            for (const {column, row, kind, firstCell} of picture.animated) {
                const frame = Math.floor(this._playedMs / kind.frameMs) % kind.frames;
                this.paint(this.nextTileSprite(shown), shown.pictures.pictureOf(firstCell + frame), left + column * tileSet.tileWidthUnits, top + row * tileSet.tileHeightUnits, depth);
            }
        }
        this.forgetUnseen(shown);
    }

    private piecesInView(map: TileMap, left: number, top: number, pieceWidth: number, pieceHeight: number): TilePiece[] {
        const view = this._view, firstColumn = Math.floor(-left / pieceWidth), lastColumn = Math.floor((view.widthUnits - left) / pieceWidth);
        const firstRow = Math.floor(-top / pieceHeight), lastRow = Math.floor((view.heightUnits - top) / pieceHeight), inView: TilePiece[] = [];
        if ((lastColumn - firstColumn + 1) * (lastRow - firstRow + 1) > map.pieceCount) {
            for (const piece of map.pieces) if (piece.column >= firstColumn && piece.column <= lastColumn && piece.row >= firstRow && piece.row <= lastRow) inView.push(piece);
            return inView.sort((a, b) => a.row - b.row || a.column - b.column);
        }
        for (let row = firstRow; row <= lastRow; row++) {
            for (let column = firstColumn; column <= lastColumn; column++) {
                const piece = map.pieceIn(column, row);
                if (piece !== undefined) inView.push(piece);
            }
        }
        return inView;
    }

    private shownPiece(map: TileMap, {pieces, pictures}: ShownMap, piece: TilePiece): ShownPiece {
        const seenFrame = this.world.time.frameCount;
        let shown = pieces.get(piece);
        if (shown === undefined || shown.picture.version !== piece.version) pieces.set(piece, shown = {picture: pictures.pieceOf(map, piece), sprite: new TileSprite(), seenFrame});
        shown.seenFrame = seenFrame;
        return shown;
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

    private forgetUnseen({pieces}: ShownMap): void {
        const oldest = this.world.time.frameCount - FRAMES_KEPT_UNSEEN;
        for (const [piece, {seenFrame}] of pieces) if (seenFrame < oldest) pieces.delete(piece);
    }
}
