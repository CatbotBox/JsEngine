import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Vec} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {Camera, pointerWorldPositionInto, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {Walker} from "./walker";

export const GROUND_Y = 0;
const FIGURE_HALF_WIDTH = 5;
const FIGURE_HALF_HEIGHT = 8;

export class Field extends Resource {
    public readonly view = new WorldViewRect();
    public readonly pointer = {x: 0, y: 0};
}

export class FieldSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const camera = this._cameras.tryGetSingleton({screen: ScreenSize, place: LocalToWorld});
        if (camera === undefined) return;
        const {view, pointer} = this.world.resources.getOrCreate(Field), input = this.world.resources.get(Input);
        const {screen, place} = camera;
        worldViewRectInto(view, Vec.x(place.position), Vec.y(place.position), screen.x, screen.y);
        pointerWorldPositionInto(pointer, view, input.pointerX, input.pointerY);
    }
}

function clamp(value: number, lowest: number, highest: number): number {
    return Math.max(lowest, Math.min(highest, value));
}

export class FieldEdgeSystem extends System {
    private readonly _walkers = this.createEntityQuery([Walker, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [FieldSystem, MotionSystem];
    }

    onUpdate(): void {
        const {view} = this.world.resources.getOrCreate(Field);
        if (view.widthUnits === 0) return;
        this._walkers.stream({write: {position: LocalPosition, velocity: Velocity}}).forEach(({position, velocity}) => {
            const x = clamp(position.x, view.xMin + FIGURE_HALF_WIDTH, view.xMax - FIGURE_HALF_WIDTH);
            const y = clamp(position.y, view.yMin + FIGURE_HALF_HEIGHT, GROUND_Y);
            if (x !== position.x) velocity.xUnitsPerSecond = 0;
            if (y !== position.y) velocity.yUnitsPerSecond = 0;
            position.x = x;
            position.y = y;
        });
    }
}
