import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Vec} from "@jsengine/engine/math";
import {Camera, pointerWorldPositionInto, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalToWorld} from "@jsengine/engine/translation";

export class PointerInWorld extends Resource {
    public x = 0;
    public y = 0;
}

export class PointerInWorldSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private readonly _view = new WorldViewRect();

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(PointerInWorld);
    }

    onUpdate(): void {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize, place: LocalToWorld});
        if (camera === undefined) return;
        const position = camera.place.position;
        worldViewRectInto(this._view, Vec.x(position), Vec.y(position), camera.screenSize.x, camera.screenSize.y);
        const input = this.world.resources.get(Input);
        pointerWorldPositionInto(this.world.resources.get(PointerInWorld), this._view, input.pointerX, input.pointerY);
    }
}
