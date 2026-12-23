import type {CrowdSprite} from "../../../engine/rendering/2d/spriteCrowd";
import {DepthOrder} from "./depthOrder";

const INITIAL_CAPACITY = 64;
const GROWTH_FACTOR = 2;

export type SpriteBlit = (sprite: CrowdSprite, xPx: number, yPx: number, depth: number) => void;

export class SpriteDrawList {
    private readonly _sprites: CrowdSprite[] = [];
    private readonly _order = new DepthOrder();
    private _xPx = new Int32Array(INITIAL_CAPACITY);
    private _yPx = new Int32Array(INITIAL_CAPACITY);
    private _count = 0;

    public begin(): void {
        this._count = 0;
        this._order.begin();
    }

    public add(sprite: CrowdSprite, xPx: number, yPx: number, depth: number): void {
        const slot = this._count++;
        if (slot === this._xPx.length) this.grow();
        this._sprites[slot] = sprite;
        this._xPx[slot] = xPx;
        this._yPx[slot] = yPx;
        this._order.add(depth);
    }

    public blitBackToFront(blit: SpriteBlit): void {
        const order = this._order;
        const slots = order.isBackToFront ? undefined : order.slotsBackToFront();
        for (let position = 0; position < this._count; position++) {
            const slot = slots === undefined ? position : slots[position];
            blit(this._sprites[slot], this._xPx[slot], this._yPx[slot], order.depthAt(slot));
        }
        if (this._sprites.length > this._count) this._sprites.length = this._count;
    }

    private grow(): void {
        const capacity = this._xPx.length * GROWTH_FACTOR;
        const xPx = new Int32Array(capacity), yPx = new Int32Array(capacity);
        xPx.set(this._xPx);
        yPx.set(this._yPx);
        this._xPx = xPx;
        this._yPx = yPx;
    }
}
