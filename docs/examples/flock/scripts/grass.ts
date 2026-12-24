import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {MotionSystem} from "@jsengine/engine/motion";
import {FreeGround, FreeGroundSystem} from "./freeGround";
import {isInQuietPlace, QuietPlace} from "./quietPlace";

const PATCH_WIDTH = 26;
const PATCH_HEIGHT = 22;
const PLACES_ACROSS = 19;
const PLACES_DOWN = 17;
const STEP_ACROSS = 7;
const STEP_DOWN = 5;
const STEP_PER_ROW = 11;

export class Grass extends Component {
    public tuft: PrefabAsset | undefined = undefined;
}

export class Tuft extends Component {
}

function remainder(value: number, size: number): number {
    return (value % size + size) % size;
}

export class GrassSystem extends System {
    private readonly _grass = this.createEntityQuery([Grass]);
    private readonly _quietPlaces = this.createEntityQuery([QuietPlace, LocalPosition]);
    private readonly _tufts = this.createEntityQuery([Tuft, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FreeGroundSystem, MotionSystem];
    }

    onUpdate(): void {
        const tuft = this._grass.tryGetSingleton({grass: Grass})?.grass.tuft;
        if (tuft === undefined) return;
        const ground = this.world.resources.get(FreeGround), {left, top, right, bottom} = ground.view;
        const firstColumn = Math.floor(left / PATCH_WIDTH), columns = Math.ceil((right - left) / PATCH_WIDTH) + 1, firstRow = Math.floor(top / PATCH_HEIGHT), rows = Math.ceil((bottom - top) / PATCH_HEIGHT) + 1;
        const wanted = columns * rows, commands = commandBufferOf(this.world), spawner = this.world.resources.get(PrefabSpawner);
        for (let missing = wanted - this._tufts.enabledEntityCount(); missing > 0; missing--) spawner.spawn(commands, tuft);
        let index = 0;
        this._tufts.stream({write: {position: LocalPosition}}, {includeEntity: true}).forEach(({entity, position}) => {
            if (index >= wanted) commands.destroyEntity(entity);
            const column = firstColumn + index % columns, row = firstRow + Math.floor(index / columns);
            index++;
            const x = Math.floor(column * PATCH_WIDTH + remainder(column * STEP_ACROSS + row * STEP_PER_ROW, PLACES_ACROSS)), y = Math.floor(row * PATCH_HEIGHT + remainder(row * STEP_DOWN + column * STEP_PER_ROW, PLACES_DOWN));
            const isFree = ground.isFree(x, y) && !isInQuietPlace(this._quietPlaces, x, y);
            position.x = isFree ? x : -Infinity;
            position.y = y;
        });
    }
}
