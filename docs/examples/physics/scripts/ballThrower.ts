import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {HALF, Vec, Vec3} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {PhysicsBody} from "@jsengine/engine/physics";
import {Camera, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {FieldOfView} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

interface View {
    readonly fov: Readonly<FieldOfView>;
    readonly screen: Readonly<ScreenSize>;
    readonly place: Readonly<LocalToWorld>;
}

export class BallThrower extends Component {
    public ball: PrefabAsset | undefined = undefined;
    public unitsPerSecond = 26;
    public mass = 4;
    public bounciness = 0.3;
}

export class BallThrowingSystem extends System {
    private readonly _throwers = this.createEntityQuery([BallThrower]);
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
        const input = this.world.resources.get(Input);
        const isAimed = input.buttonPressed(PointerButton.Left);
        if (!isAimed && !input.actionPressed(this._actions.throwBall)) return;
        const thrower = this._throwers.tryGetSingleton({thrower: BallThrower})?.thrower;
        const view = this._cameras.tryGetSingleton({fov: FieldOfView, screen: ScreenSize, place: LocalToWorld});
        if (thrower === undefined || view === undefined) return;
        if (isAimed) this.aimThrough(input.pointerX, input.pointerY, view);
        else this.aimThrough(view.screen.x * HALF, view.screen.y * HALF, view);
        this.throwBall(thrower, view.place.position);
    }

    private throwBall(thrower: Readonly<BallThrower>, from: Readonly<Vec3>): void {
        if (thrower.ball === undefined) return;
        const spawner = this.world.resources.get(PrefabSpawner);
        const ball = spawner.spawn(commandBufferOf(this.world), thrower.ball);
        ball.rootComponent(LocalPosition).xyz = from;
        const body = ball.rootComponent(PhysicsBody);
        body.mass = thrower.mass;
        body.restitution = thrower.bounciness;
        const velocity = ball.rootComponent(Velocity);
        velocity.xUnitsPerSecond = Vec.x(this._direction) * thrower.unitsPerSecond;
        velocity.yUnitsPerSecond = Vec.y(this._direction) * thrower.unitsPerSecond;
        velocity.zUnitsPerSecond = Vec.z(this._direction) * thrower.unitsPerSecond;
    }

    private aimThrough(pointerX: number, pointerY: number, {fov, screen, place}: View): void {
        const halfWidth = screen.x * HALF, halfHeight = screen.y * SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF;
        const slope = Math.tan(fov.radians * HALF) / halfHeight;
        const right = (pointerX - halfWidth) * slope;
        const up = (halfHeight - pointerY * SCREEN_UNIT_HEIGHT_PER_WIDTH) * slope;
        LocalToWorld.transformDirection(place.matrix, Vec3.alloc(right, up, 1), this._direction);
        Vec.normalizeInto(this._direction, this._direction);
    }
}
