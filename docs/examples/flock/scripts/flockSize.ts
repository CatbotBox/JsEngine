import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import {seededRandomOf} from "@jsengine/engine/math";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {Int, PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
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
    private readonly _flocks = this.createEntityQuery([Flock]);
    private readonly _sheep = this.createEntityQuery([Wandering]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FreeGroundSystem];
    }

    onUpdate(): void {
        const found = this._flocks.tryGetSingleton({flock: Flock});
        if (found?.flock.sheep === undefined) return;
        const {sheep, size} = found.flock, count = this._sheep.enabledEntityCount();
        if (count < size) this.addSheep(sheep, size - count);
        if (count > Math.max(0, size)) this.removeSheep(count - Math.max(0, size));
    }

    private addSheep(sheep: PrefabAsset, missing: number): void {
        const commands = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner), ground = this.world.resources.get(FreeGround);
        const random = seededRandomOf(this.world, RANDOM_SEED), endMs = performance.now() + MOST_MS_PER_TICK;
        for (; missing > 0 && performance.now() < endMs; missing--) {
            Object.assign(spawner.spawn(commands, sheep).rootComponent(LocalPosition), ground.somewhere(random) ?? OUT_OF_SIGHT);
        }
    }

    private removeSheep(surplus: number): void {
        const commands = commandBufferOf(this.world), endMs = performance.now() + MOST_MS_PER_TICK;
        this._sheep.stream({}, {includeEntity: true}).consume(({entity}) => {
            if (surplus-- > 0 && performance.now() < endMs) commands.destroyEntity(entity);
        });
    }
}
