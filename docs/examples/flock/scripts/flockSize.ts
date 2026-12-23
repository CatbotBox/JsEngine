import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import {HALF, seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem} from "@jsengine/engine/motion";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {Wandering} from "./sheep";

const RANDOM_SEED = 3;

export class Flock extends Component {
    public sheep: PrefabAsset | undefined = undefined;
    public size = 40;
}

export class Field extends Component {
    public widthUnits = 72;
    public heightUnits = 40;
}

export class FlockSizeSystem extends System {
    private readonly _flocks = this.createEntityQuery([Flock, Field]);
    private readonly _sheep = this.createEntityQuery([Wandering]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const found = this._flocks.tryGetSingleton({flock: Flock, field: Field});
        if (found?.flock.sheep === undefined) return;
        const {flock: {sheep, size}, field} = found;
        const commands = commandBufferOf(this.world);
        const random = seededRandomOf(this.world, RANDOM_SEED);
        let count = this._sheep.enabledEntityCount();
        for (; count < size; count++) {
            const position = this.world.resources.get(PrefabSpawner).spawn(commands, sheep).rootComponent(LocalPosition);
            position.x = (random.next() - HALF) * field.widthUnits;
            position.y = (random.next() - HALF) * field.heightUnits;
        }
        this._sheep.stream({}, {includeEntity: true}).forEach(({entity}) => {
            if (count-- > size) commands.destroyEntity(entity);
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
        if (field === undefined) return;
        const farX = field.widthUnits * HALF, farY = field.heightUnits * HALF;
        this._sheep.stream({write: {position: LocalPosition}}).forEach(({position}) => {
            position.x = Math.max(-farX, Math.min(farX, position.x));
            position.y = Math.max(-farY, Math.min(farY, position.y));
        });
    }
}
