import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {actionAxis, Input, PointerButton} from "@jsengine/engine/input";
import {HALF, MS_PER_SECOND, Vec, Vec3} from "@jsengine/engine/math";
import {Camera, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {FieldOfView, PointLight, RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const FARTHEST_LEFT = -5.5;
const FARTHEST_RIGHT = 5.5;
const NEAREST = -2.5;
const FARTHEST = 5;

interface View {
    readonly fov: Readonly<FieldOfView>;
    readonly screen: Readonly<ScreenSize>;
    readonly place: Readonly<LocalToWorld>;
}

type Place = Pick<LocalPosition, "x" | "y" | "z">;

function clamp(value: number, lowest: number, highest: number): number {
    return Math.min(highest, Math.max(lowest, value));
}

export class Lamp extends Component {
    public unitsPerSecond = 4;
}

export class LampMovingSystem extends System {
    private readonly _lamps = this.createEntityQuery([Lamp, LocalPosition]);
    private readonly _cameras = this.createEntityQuery([Camera, FieldOfView, ScreenSize, LocalToWorld]);
    private readonly _direction = Vec3.alloc();
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        const right = actionAxis(input, this._actions.moveRight, this._actions.moveLeft);
        const away = actionAxis(input, this._actions.moveUp, this._actions.moveDown);
        const isPointed = input.buttonPressed(PointerButton.Left) || input.buttonHeld(PointerButton.Left);
        if (right === 0 && away === 0 && !isPointed) return;
        const view = this._cameras.tryGetSingleton({fov: FieldOfView, screen: ScreenSize, place: LocalToWorld});
        this._lamps.stream({read: {lamp: Lamp}, write: {position: LocalPosition}}).forEach(({lamp, position}) => {
            if (isPointed && view !== undefined) this.moveUnderPointer(position, input.pointerX, input.pointerY, view);
            position.x = clamp(position.x + right * lamp.unitsPerSecond * seconds, FARTHEST_LEFT, FARTHEST_RIGHT);
            position.z = clamp(position.z + away * lamp.unitsPerSecond * seconds, NEAREST, FARTHEST);
        });
    }

    private moveUnderPointer(lamp: Place, pointerX: number, pointerY: number, view: View): void {
        this.aimThrough(pointerX, pointerY, view);
        const camera = view.place.position;
        const distance = (lamp.y - Vec.y(camera)) / Vec.y(this._direction);
        if (!Number.isFinite(distance) || distance <= 0) return;
        lamp.x = Vec.x(camera) + Vec.x(this._direction) * distance;
        lamp.z = Vec.z(camera) + Vec.z(this._direction) * distance;
    }

    private aimThrough(pointerX: number, pointerY: number, {fov, screen, place}: View): void {
        const halfWidth = screen.x * HALF, halfHeight = screen.y * SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF;
        const slope = Math.tan(fov.radians * HALF) / halfHeight;
        const right = (pointerX - halfWidth) * slope;
        const up = (halfHeight - pointerY * SCREEN_UNIT_HEIGHT_PER_WIDTH) * slope;
        LocalToWorld.transformDirection(place.matrix, Vec3.alloc(right, up, 1), this._direction);
    }
}

export class LampColorSystem extends System {
    private readonly _lamps = this.createEntityQuery([Lamp, PointLight, RenderMesh]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this._lamps.stream({read: {light: PointLight}, write: {mesh: RenderMesh}})
            .forEach(({light, mesh}) => {
                mesh.color = light.color;
            });
    }
}
