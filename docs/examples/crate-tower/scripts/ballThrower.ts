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

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        if (!input.buttonPressed(PointerButton.Left)) return;
        const thrower = this._throwers.tryGetSingleton({thrower: BallThrower})?.thrower;
        const camera = this._cameras.tryGetSingleton({fov: FieldOfView, screen: ScreenSize, place: LocalToWorld});
        if (thrower?.ball === undefined || camera === undefined) return;

        this.aimThrough(input.pointerX, input.pointerY, camera);
        const ball = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), thrower.ball);
        ball.rootComponent(LocalPosition).xyz = camera.place.position;
        const body = ball.rootComponent(PhysicsBody);
        body.mass = thrower.mass;
        body.restitution = thrower.bounciness;
        const velocity = ball.rootComponent(Velocity);
        velocity.xUnitsPerSecond = Vec.x(this._direction) * thrower.unitsPerSecond;
        velocity.yUnitsPerSecond = Vec.y(this._direction) * thrower.unitsPerSecond;
        velocity.zUnitsPerSecond = Vec.z(this._direction) * thrower.unitsPerSecond;
    }

    private aimThrough(pointerX: number, pointerY: number, {fov, screen, place}: {readonly fov: Readonly<FieldOfView>, readonly screen: Readonly<ScreenSize>, readonly place: Readonly<LocalToWorld>}): void {
        const halfWidth = screen.x * HALF, halfHeight = screen.y * SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF;
        const slope = Math.tan(fov.radians * HALF) / halfHeight;
        const right = (pointerX - halfWidth) * slope;
        const up = (halfHeight - pointerY * SCREEN_UNIT_HEIGHT_PER_WIDTH) * slope;
        LocalToWorld.transformDirection(place.matrix, Vec3.alloc(right, up, 1), this._direction);
        Vec.normalizeInto(this._direction, this._direction);
    }
}
