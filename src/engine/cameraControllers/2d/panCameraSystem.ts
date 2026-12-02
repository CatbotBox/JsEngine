import {BeforeTranslationSystemGroup} from "../../core/beforeTranslationSystemGroup";
import {INCLUDING_DISABLED} from "../../core/entityStreamOptions";
import {System} from "../../core/system";
import type {SystemCtor} from "../../core/system";
import {actionStepWithoutKeyDown} from "../../input/actionStepWithoutKeyDown";
import {Input} from "../../input/input";
import {resolveInputActions} from "../../input/inputActionResolution";
import type {ResolvedInputActions} from "../../input/inputActionResolution";
import {LocalPosition} from "../../translation/localPosition";
import {PanCamera} from "./panCamera";

export const PanCameraAction = {
    Up: "panCameraUp",
    Down: "panCameraDown",
    Left: "panCameraLeft",
    Right: "panCameraRight",
} as const;

type PanCameraActions = ResolvedInputActions<typeof PanCameraAction>;

const NO_STEP = 0;
const POSITIVE = 1;
const NEGATIVE = -1;

export class PanCameraSystem extends System {
    private _cameras = this.createEntityQuery([PanCamera, LocalPosition]);
    private _actions!: PanCameraActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = resolveInputActions(this.world, PanCameraAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            if (input.isActionEvent(event, actions.Up)) this.pan(NO_STEP, NEGATIVE);
            if (input.isActionEvent(event, actions.Down)) this.pan(NO_STEP, POSITIVE);
            if (input.isActionEvent(event, actions.Left)) this.pan(NEGATIVE, NO_STEP);
            if (input.isActionEvent(event, actions.Right)) this.pan(POSITIVE, NO_STEP);
        }
        if (actionStepWithoutKeyDown(this.world, actions.Up)) this.pan(NO_STEP, NEGATIVE);
        if (actionStepWithoutKeyDown(this.world, actions.Down)) this.pan(NO_STEP, POSITIVE);
        if (actionStepWithoutKeyDown(this.world, actions.Left)) this.pan(NEGATIVE, NO_STEP);
        if (actionStepWithoutKeyDown(this.world, actions.Right)) this.pan(POSITIVE, NO_STEP);
    }

    private pan(directionX: number, directionY: number): void {
        this._cameras.stream({read: {camera: PanCamera}, write: {position: LocalPosition}}, INCLUDING_DISABLED).consume(({camera, position}) => {
            if (directionX !== NO_STEP) position.x += directionX * camera.stepXUnits;
            if (directionY !== NO_STEP) position.y += directionY * camera.stepYUnits;
        });
    }
}

export const PAN_CAMERA_SYSTEMS: readonly SystemCtor<System>[] = [PanCameraSystem];
