import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, getEntityCreationOrder, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {seededRandomOf} from "@jsengine/engine/math";
import {randomRgb} from "./color";
import {RandomizeTint} from "./components";
import {Demo2dConfig} from "./config";

const RANDOMIZE_TINT_PRIORITY = -30;

function byCreationOrder(a: Entity, b: Entity): number {
    return getEntityCreationOrder(a)! - getEntityCreationOrder(b)!;
}

export class RandomizeTintSystem extends System {
    private _tintRequests = this.createEntityQuery([RandomizeTint, Sprite]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return RANDOMIZE_TINT_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
    }

    onUpdate(): void {
        if (this._tintRequests.entityCountIncludingDisabled() === 0) return;
        const requested: Entity[] = [];
        this._tintRequests.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => {
            requested.push(entity);
        });
        const random = seededRandomOf(this.world, this.world.resources.get(Demo2dConfig).randomSeed);
        const buffer = commandBufferOf(this.world);
        const tints = new Map<Entity, number>();
        for (const entity of requested.sort(byCreationOrder)) tints.set(entity, randomRgb(random));
        this._tintRequests.stream({write: {sprite: Sprite}}, ENTITIES_INCLUDING_DISABLED).consume(({entity, sprite}) => {
            sprite.tint = tints.get(entity)!;
            buffer.removeComponent(entity, RandomizeTint);
        });
    }
}
