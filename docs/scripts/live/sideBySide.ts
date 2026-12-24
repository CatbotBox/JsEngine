import {betweenBands, equalBands, onlyBand, withDividerAt} from "./bandEdges";
import type {BandEdges} from "./bandEdges";

export type BandChange = "glides" | "atOnce";

const GLIDE_MS = 250;
const KEY_STEP = 0.05;
const NOT_CHOSEN = -1;
const HALF = 0.5;

function eased(part: number): number {
    return part < HALF ? part * part / HALF : 1 - (1 - part) * (1 - part) / HALF;
}

export class SideBySide {
    private _from: BandEdges;
    private _to: BandEdges;
    private _glidedMs = GLIDE_MS;
    private _chosen = NOT_CHOSEN;

    public constructor(private readonly count: number) {
        this._from = this._to = equalBands(count);
    }

    public get edges(): BandEdges {
        return this._glidedMs >= GLIDE_MS ? this._to : betweenBands(this._from, this._to, eased(this._glidedMs / GLIDE_MS));
    }

    public get chosen(): number {
        return this._chosen;
    }

    public choose(band: number, change: BandChange): void {
        const from = this.edges;
        this._chosen = band === this._chosen ? NOT_CHOSEN : band;
        this._from = from;
        this._to = this._chosen === NOT_CHOSEN ? equalBands(this.count) : onlyBand(this.count, this._chosen);
        this._glidedMs = change === "glides" ? 0 : GLIDE_MS;
    }

    public moveDivider(divider: number, part: number): void {
        this._to = withDividerAt(this.edges, divider, part);
        this._glidedMs = GLIDE_MS;
        this._chosen = NOT_CHOSEN;
    }

    public stepDivider(divider: number, steps: number): void {
        this.moveDivider(divider, this.edges[divider + 1] + steps * KEY_STEP);
    }

    public advance(milliseconds: number): void {
        if (this._glidedMs < GLIDE_MS) this._glidedMs = Math.min(GLIDE_MS, this._glidedMs + milliseconds);
    }
}
