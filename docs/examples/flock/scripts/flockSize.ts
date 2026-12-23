import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import {HALF, seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem} from "@jsengine/engine/motion";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {Int, PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Field} from "./field";
import {FreeGround, FreeGroundSystem} from "./freeGround";
import {Wandering} from "./sheep";

const RANDOM_SEED = 3;
const MOST_MS_PER_TICK = 4;
const OUT_OF_SIGHT = {x: -Infinity, y: -Infinity};

export class Flock extends Component {
    public sheep: PrefabAsset | undefined = undefined;
    public size: Int = 40;
}

export class FlockSizeSystem extends System {
    private readonly _flocks = this.createEntityQuery([Flock, Field]);
    private readonly _sheep = this.createEntityQuery([Wandering]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FreeGroundSystem];
    }

    onUpdate(): void {
        const found = this._flocks.tryGetSingleton({flock: Flock, field: Field});
        if (found?.flock.sheep === undefined) return;
        const {flock: {sheep, size}, field} = found, count = this._sheep.enabledEntityCount();
        if (count < size) this.addSheep(sheep, field, size - count);
        if (count > Math.max(0, size)) this.removeSheep(count - Math.max(0, size));
    }

    private addSheep(sheep: PrefabAsset, {widthUnits, heightUnits, isOpen}: Readonly<Field>, missing: number): void {
        const commands = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner), ground = this.world.resources.get(FreeGround);
        const random = seededRandomOf(this.world, RANDOM_SEED), endMs = performance.now() + MOST_MS_PER_TICK;
        for (; missing > 0 && performance.now() < endMs; missing--) {
            const position = spawner.spawn(commands, sheep).rootComponent(LocalPosition);
            if (isOpen) Object.assign(position, ground.somewhere(random) ?? OUT_OF_SIGHT);
            else Object.assign(position, {x: (random.next() - HALF) * widthUnits, y: (random.next() - HALF) * heightUnits});
        }
    }

    private removeSheep(surplus: number): void {
        const commands = commandBufferOf(this.world), endMs = performance.now() + MOST_MS_PER_TICK;
        this._sheep.stream({}, {includeEntity: true}).consume(({entity}) => {
            if (surplus-- > 0 && performance.now() < endMs) commands.destroyEntity(entity);
        });
    }
}

export class FieldEdgeSystem extends System {
    private readonly _fields = this.createEntityQuery([Field]);
    private readonly _sheep = this.createEntityQuery([Wandering, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem];
    }

    onUpdate(): void {
        const field = this._fields.tryGetSingleton({field: Field})?.field;
        if (field === undefined || field.isOpen) return;
        const farX = field.widthUnits * HALF, farY = field.heightUnits * HALF;
        this._sheep.stream({write: {position: LocalPosition}}).forEach(({position}) => {
            position.x = Math.max(-farX, Math.min(farX, position.x));
            position.y = Math.max(-farY, Math.min(farY, position.y));
        });
    }
}
