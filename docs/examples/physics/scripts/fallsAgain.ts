import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {AngularVelocity, Velocity} from "@jsengine/engine/motion";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LOWEST_UNITS = -4;
const NEVER = 0;

interface Start {
    readonly position: readonly [x: number, y: number, z: number];
    readonly rotation: readonly [x: number, y: number, z: number, w: number];
    seconds: number;
}

export class FallsAgain extends Component {
    public everySeconds = NEVER;
}

export class FallingAgainSystem extends System {
    private readonly _things = this.createEntityQuery([FallsAgain, LocalPosition, LocalRotation, Velocity, AngularVelocity]);
    private readonly _starts = new Map<Entity, Start>();
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const isAsked = this.world.resources.get(Input).actionPressed(this._actions.again), seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._things.stream({read: {falling: FallsAgain, position: LocalPosition, rotation: LocalRotation}}, {includeEntity: true}).consume(({entity, falling, position, rotation}) => {
            const start = this._starts.get(entity) ?? {position: [position.x, position.y, position.z], rotation: [rotation.x, rotation.y, rotation.z, rotation.w], seconds: 0};
            this._starts.set(entity, start);
            start.seconds += seconds;
            const isLate = falling.everySeconds !== NEVER && start.seconds >= falling.everySeconds;
            if (isAsked || isLate || position.y < LOWEST_UNITS) this.putBack(entity, start);
        });
    }

    private putBack(entity: Entity, start: Start): void {
        const {entityManager} = this, [x, y, z] = start.position, [rx, ry, rz, rw] = start.rotation;
        start.seconds = 0;
        Object.assign(entityManager.getComponent<LocalPosition>(entity, LocalPosition)!, {x, y, z});
        Object.assign(entityManager.getComponent<LocalRotation>(entity, LocalRotation)!, {x: rx, y: ry, z: rz, w: rw});
        Object.assign(entityManager.getComponent<Velocity>(entity, Velocity)!, new Velocity());
        Object.assign(entityManager.getComponent<AngularVelocity>(entity, AngularVelocity)!, new AngularVelocity());
    }
}
