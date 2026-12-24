import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {actionAxis, Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const DEFAULT_SPEED_UNITS_PER_SECOND = 20;
const NO_MOVEMENT = 0;

export class PlayerMovement extends Component {
    public speedUnitsPerSecond = DEFAULT_SPEED_UNITS_PER_SECOND;
}

export class PlayerMovementSystem extends System {
    private readonly _playerMovementEntities = this.createEntityQuery([PlayerMovement, LocalPosition]);
    private readonly _moverColumns = {read: {mover: PlayerMovement}, write: {position: LocalPosition}};
    private _actions!: ProjectInputActions;
    private _stepX = NO_MOVEMENT;
    private _stepY = NO_MOVEMENT;
    private _seconds = NO_MOVEMENT;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAllForUpdate(this._playerMovementEntities);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        this._stepX = actionAxis(input, this._actions.moveRight, this._actions.moveLeft);
        this._stepY = actionAxis(input, this._actions.moveDown, this._actions.moveUp);
        if (this._stepX === NO_MOVEMENT && this._stepY === NO_MOVEMENT) return;
        this._seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._playerMovementEntities.stream(this._moverColumns).consume(this.move);
    }

    private readonly move = ({mover, position}: {readonly mover: Readonly<PlayerMovement>, readonly position: Pick<LocalPosition, "x" | "y">}): void => {
        const distance = mover.speedUnitsPerSecond * this._seconds;
        position.x += this._stepX * distance;
        position.y += this._stepY * distance;
    };
}
