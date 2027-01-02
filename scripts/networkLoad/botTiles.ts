import {TilePieceReader} from "../../src/engine/tileMaps/online";
import type {TilePieceSink} from "../../src/engine/tileMaps/online";
import type {ViewedMap} from "./loadGame";
import type {Spot} from "./loadScenario";

const NO_COUNT = 0;

function keyOf(column: number, row: number): string {
    return `${column},${row}`;
}

export class BotTiles {
    public views = NO_COUNT;
    public viewsWithHoles = NO_COUNT;
    public bytes = NO_COUNT;
    public walkedUnits = NO_COUNT;
    private _lastSpot: Spot | undefined;
    private readonly _held = new Set<string>();
    private readonly _reader = new TilePieceReader();
    private readonly _sink: TilePieceSink = {
        map: () => undefined,
        forgotten: (column, row) => void this._held.delete(keyOf(column, row)),
        whole: (column, row) => void this._held.add(keyOf(column, row)),
        changed: () => undefined,
    };

    public clearCounts(): void {
        this.views = this.viewsWithHoles = this.bytes = this.walkedUnits = NO_COUNT;
    }

    public receive(body: Uint8Array): void {
        this.bytes += body.length;
        this._reader.read(body, this._sink);
    }

    public look({x, y}: Spot, {pieceUnits, halfViewWidthUnits, halfViewHeightUnits}: ViewedMap): void {
        this.views++;
        if (this._lastSpot !== undefined) this.walkedUnits += Math.hypot(x - this._lastSpot.x, y - this._lastSpot.y);
        this._lastSpot = {x, y};
        for (let row = Math.floor((y - halfViewHeightUnits) / pieceUnits); row <= Math.floor((y + halfViewHeightUnits) / pieceUnits); row++) {
            for (let column = Math.floor((x - halfViewWidthUnits) / pieceUnits); column <= Math.floor((x + halfViewWidthUnits) / pieceUnits); column++) {
                if (this._held.has(keyOf(column, row))) continue;
                this.viewsWithHoles++;
                return;
            }
        }
    }
}
