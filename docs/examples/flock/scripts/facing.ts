import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {mirroredSpriteImageX, Sprite} from "@jsengine/engine/rendering/2d";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Wandering} from "./sheep";

const LEAST_UNITS_PER_SECOND = 0.5;

export class FacingSystem extends System {
    private readonly _sheep = this.createEntityQuery([Wandering, Velocity, Sprite]);
    private readonly _right = new Set<SpriteImage>();
    private readonly _mirrored = new WeakMap<SpriteImage, SpriteImage>();

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem];
    }

    onUpdate(): void {
        this._sheep.stream({read: {velocity: Velocity}, write: {sprite: Sprite}}).forEach(({velocity: {xUnitsPerSecond}, sprite}) => {
            const {image} = sprite;
            if (image === undefined || Math.abs(xUnitsPerSecond) < LEAST_UNITS_PER_SECOND) return;
            if (!this._mirrored.has(image)) this.learn(image);
            if (this._right.has(image) !== xUnitsPerSecond > 0) sprite.image = this._mirrored.get(image);
        });
    }

    private learn(image: SpriteImage): void {
        const mirrored = mirroredSpriteImageX(image);
        this._right.add(image);
        this._mirrored.set(image, mirrored);
        this._mirrored.set(mirrored, image);
    }
}
