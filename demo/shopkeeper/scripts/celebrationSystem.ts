import {Ease} from "@jsengine/engine/animation";
import {Mulberry32Random} from "@jsengine/engine/math";
import {flySprite} from "./effects";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../generated/resources";

const CONFETTI_SEED = 7;
const BOTH_SIDES = 2;

export class ShopCelebrationSystem extends ShopSystem {
    private _phase: ShopPhase = ShopPhase.Title;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const phase = this.world.resources.get(ShopState).phase;
        if (phase === ShopPhase.Won && this._phase !== ShopPhase.Won) this.throwConfetti();
        this._phase = phase;
    }

    private throwConfetti(): void {
        const {image, count, fallMs, spreadMs, halfWidthUnits, topUnits, bottomUnits, colors} = this.world.resources.get(ShopConfig).effects.confetti;
        const random = new Mulberry32Random(CONFETTI_SEED), column = () => (random.next() * BOTH_SIDES - 1) * halfWidthUnits;
        for (let piece = 0; piece < count; piece++) {
            const x = column(), drift = column() / halfWidthUnits;
            flySprite(this.world, {
                image, tint: colors[piece % colors.length], from: {x, y: topUnits}, to: {x: x + drift, y: bottomUnits},
                flyMs: fallMs, ease: Ease.Linear, delayMs: random.next() * spreadMs,
            });
        }
    }
}
