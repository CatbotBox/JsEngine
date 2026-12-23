import {BeforeTranslationSystemGroup, Resource, System} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {MS_PER_SECOND, Vec} from "@jsengine/engine/math";
import {Camera, pointerWorldPositionInto, ScreenSize, WorldViewRect, worldViewRectInto} from "@jsengine/engine/rendering";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {isInQuietPlace, QuietPlace} from "./quietPlace";
import {Wandering} from "./sheep";
import {SHEEP_HALF_HEIGHT, SHEEP_HALF_WIDTH} from "./sheepBody";

const SECONDS_TO_REST = 0.5;
const TOUCH_UNITS = 2;
const NOWHERE = Infinity;

export class PointerInWorld extends Resource {
    public x = 0;
    public y = 0;
}

export class PointerInWorldSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize, LocalToWorld]);
    private readonly _quietPlaces = this.createEntityQuery([QuietPlace, LocalPosition]);
    private readonly _sheep = this.createEntityQuery([Wandering, LocalPosition]);
    private readonly _view = new WorldViewRect();
    private readonly _seen = {x: 0, y: 0, viewX: 0, viewY: 0};
    private _secondsAtRest = SECONDS_TO_REST;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(PointerInWorld);
    }

    onUpdate(): void {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize, place: LocalToWorld});
        if (camera === undefined) return;
        const position = camera.place.position, input = this.world.resources.get(Input), pointer = this.world.resources.get(PointerInWorld);
        worldViewRectInto(this._view, Vec.x(position), Vec.y(position), camera.screenSize.x, camera.screenSize.y);
        pointerWorldPositionInto(pointer, this._view, input.pointerX, input.pointerY);
        this.noteMoves(input);
        const isUsed = input.buttonHeld(PointerButton.Left) || input.buttonPressed(PointerButton.Left);
        const isInView = input.pointerX >= 0 && input.pointerY >= 0;
        if (isUsed || isInView && this._secondsAtRest < SECONDS_TO_REST && (!isInQuietPlace(this._quietPlaces, pointer.x, pointer.y) || this.isOnSheep(pointer))) return;
        pointer.x = pointer.y = NOWHERE;
    }

    private noteMoves({pointerX: x, pointerY: y}: Input): void {
        const seen = this._seen, {xMin: viewX, yMin: viewY} = this._view, isMoved = seen.x !== x || seen.y !== y, isScrolled = seen.viewX !== viewX || seen.viewY !== viewY;
        this._secondsAtRest = isMoved ? 0 : isScrolled ? SECONDS_TO_REST : this._secondsAtRest + this.world.time.deltaTimeMs / MS_PER_SECOND;
        Object.assign(seen, {x, y, viewX, viewY});
    }

    private isOnSheep({x, y}: Readonly<PointerInWorld>): boolean {
        let isOn = false;
        this._sheep.stream({read: {position: LocalPosition}}).forEach(({position}) => {
            isOn ||= Math.abs(x - position.x) < SHEEP_HALF_WIDTH + TOUCH_UNITS && Math.abs(y - position.y) < SHEEP_HALF_HEIGHT + TOUCH_UNITS;
        });
        return isOn;
    }
}
