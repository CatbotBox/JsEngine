import type {Entity} from "../../engine/core";
import {EMPTY_LETTER} from "../../engine/tileMaps/tilePiece";
import {MOST_TILES_PER_STROKE, paintedTileCount} from "../../engine/tileMaps/tilePainting";
import {tilesInRectangle, tilesOnLine} from "../../engine/tileMaps/tileSpans";
import type {TileRun} from "../../engine/tileMaps/tilePainting";
import type {TilePlace, TileSpan} from "../../engine/tileMaps/tileSpans";
import type {EditorWorkspace} from "./editorWorkspace";
import type {PaintMode} from "./tilePaint";
import {MOST_RUNS_PER_STROKE} from "./tilePieces";

export const NO_TILE_CHOSEN = "This tile set has no tiles to paint with; add some to it in Data Assets";
export const STROKE_TOO_LARGE = `That is too large for one stroke, which can paint at most ${MOST_TILES_PER_STROKE.toLocaleString("en")} tiles. Paint a smaller part at a time`;

export const STROKE_TOO_SCATTERED = `Too many separate pieces of the tile map would change: at most ${MOST_RUNS_PER_STROKE.toLocaleString("en")} can in one stroke. Paint a smaller part at a time`;

const COALESCE_PREFIX = "tiles:";
const LABELS: Readonly<Record<PaintMode, string>> = {brush: "Paint Tiles", eraser: "Erase Tiles", rectangle: "Paint Rectangle", fill: "Fill Tiles"};

let nextStroke = 1;

export class TileStroke {
    private readonly _key = `${COALESCE_PREFIX}${nextStroke++}`;
    private readonly _waiting: TileRun[] = [];
    private _last: TilePlace;
    private _isSending = false;
    private _isFinished = false;
    private _replaced = 0;
    private _painted = 0;
    private _isToldTooLarge = false;

    private constructor(private readonly workspace: EditorWorkspace, public readonly entity: Entity, private readonly mode: PaintMode, private readonly letter: string, private readonly start: TilePlace) {
        this._last = start;
    }

    public static begin(workspace: EditorWorkspace, entity: Entity, place: TilePlace): TileStroke | undefined {
        const {mode, letter: chosen} = workspace.tilePaint, letter = mode === "eraser" ? EMPTY_LETTER : chosen;
        if (workspace.refusedForGuest()) return undefined;
        if (letter === undefined) {
            workspace.notice("warn", NO_TILE_CHOSEN);
            return undefined;
        }
        const stroke = new TileStroke(workspace, entity, mode, letter, place);
        if (mode === "fill") void stroke.fill();
        else if (mode !== "rectangle") stroke.paint(tilesOnLine(place, place));
        return stroke;
    }

    public get corner(): TilePlace {
        return this.mode === "rectangle" ? this.start : this._last;
    }

    public moveTo(place: TilePlace): void {
        if (place.column === this._last.column && place.row === this._last.row) return;
        if (this.mode === "brush" || this.mode === "eraser") this.paint(tilesOnLine(this._last, place));
        this._last = place;
    }

    public finish(isCancelled: boolean): void {
        if (this.mode === "rectangle" && !isCancelled) this.paint(tilesInRectangle(this.start, this._last));
        this._isFinished = true;
        if (!this._isSending) this.end();
    }

    private async fill(): Promise<void> {
        const {entity, workspace, start} = this;
        this._isSending = true;
        try {
            const {letter, spans, isTooLarge} = await workspace.request({op: "getConnectedTiles", entity, ...start});
            this._isSending = false;
            if (isTooLarge) this.tellTooLarge();
            if (letter !== this.letter && spans.length > 0) this.paint(spans);
            if (!this._isSending && this._isFinished) this.end();
        } catch (error) {
            this._isSending = false;
            workspace.reportError(error);
            if (this._isFinished) this.end();
        }
    }

    private paint(spans: readonly TileSpan[]): void {
        const runs = spans.map(span => ({...span, letter: this.letter})), tiles = paintedTileCount(runs);
        if (this._painted + tiles > MOST_TILES_PER_STROKE) {
            this.tellTooLarge();
            return;
        }
        this._painted += tiles;
        for (const run of runs) this._waiting.push(run);
        if (!this._isSending) void this.send();
    }

    private async send(): Promise<void> {
        this._isSending = true;
        while (this._waiting.length > 0) {
            const painted = await this.workspace.paintTiles({entity: this.entity, runs: this._waiting.splice(0), mostReplaced: MOST_RUNS_PER_STROKE - this._replaced}, LABELS[this.mode], this._key);
            this._replaced += painted?.replaced.length ?? 0;
            if (painted?.isRefused === true) this.workspace.notice("warn", STROKE_TOO_SCATTERED);
        }
        this._isSending = false;
        if (this._isFinished) this.end();
    }

    private tellTooLarge(): void {
        if (!this._isToldTooLarge) this.workspace.notice("warn", STROKE_TOO_LARGE);
        this._isToldTooLarge = true;
    }

    private end(): void {
        this.workspace.endGesture(this._key);
    }
}
