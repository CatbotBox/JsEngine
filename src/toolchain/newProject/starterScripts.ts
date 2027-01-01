import {scriptTemplate} from "../../editor/model/projectTemplates";
import type {ScriptBody, ScriptTemplate} from "../../editor/model/projectTemplates";

export const PLAYER_MOVEMENT_SCRIPT_NAME = "PlayerMovement";
export const SPIN_SCRIPT_NAME = "Spin";
export const DEFAULT_PLAYER_SPEED_UNITS_PER_SECOND = 20;
export const DEFAULT_SPIN_RADIANS_PER_SECOND = 1;

export const SYSTEM_GROUP = "BeforeTranslationSystemGroup";
export const INPUT_ACTION_IMPORTS: readonly string[] = [
    `import {projectInputActionsOf} from "../generated/inputActions";`,
    `import type {ProjectInputActions} from "../generated/inputActions";`,
];
const NO_MOVEMENT_CONSTANT = "const NO_MOVEMENT = 0;";
export const ACTIONS_FIELD = "private _actions!: ProjectInputActions;";
const SECONDS_FIELD = "private _seconds = NO_MOVEMENT;";
export const RESOLVE_ACTIONS = "this._actions = projectInputActionsOf(this.world);";
const FRAME_SECONDS = "this._seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;";

const PLAYER_MOVEMENT_BODY: ScriptBody = {
    coreImports: [SYSTEM_GROUP],
    imports: [
        `import {actionAxis, Input} from "@jsengine/engine/input";`,
        `import {MS_PER_SECOND} from "@jsengine/engine/math";`,
        `import {LocalPosition} from "@jsengine/engine/translation";`,
        `import {GameConfig} from "../generated/resources";`,
        ...INPUT_ACTION_IMPORTS,
    ],
    constants: [`const DEFAULT_SPEED_UNITS_PER_SECOND = ${DEFAULT_PLAYER_SPEED_UNITS_PER_SECOND};`, NO_MOVEMENT_CONSTANT],
    componentFields: ["public speedUnitsPerSecond = DEFAULT_SPEED_UNITS_PER_SECOND;"],
    queryComponents: ["LocalPosition"],
    systemGroupOrNone: SYSTEM_GROUP,
    systemFields: [
        `private readonly _moverColumns = {read: {mover: ${PLAYER_MOVEMENT_SCRIPT_NAME}}, write: {position: LocalPosition}};`,
        ACTIONS_FIELD,
        "private _stepX = NO_MOVEMENT;",
        "private _stepY = NO_MOVEMENT;",
        SECONDS_FIELD,
    ],
    onCreate: [RESOLVE_ACTIONS],
    onUpdate: [
        "const input = this.world.resources.get(Input);",
        "this._stepX = actionAxis(input, this._actions.moveRight, this._actions.moveLeft);",
        "this._stepY = actionAxis(input, this._actions.moveDown, this._actions.moveUp);",
        "if (this._stepX === NO_MOVEMENT && this._stepY === NO_MOVEMENT) return;",
        "this._seconds = this.world.resources.get(GameConfig).speed * this.world.time.deltaTimeMs / MS_PER_SECOND;",
        "this._playerMovementEntities.stream(this._moverColumns).consume(this.move);",
    ],
    systemMembers: [
        `private readonly move = ({mover, position}: {readonly mover: Readonly<${PLAYER_MOVEMENT_SCRIPT_NAME}>, readonly position: Pick<LocalPosition, "x" | "y">}): void => {`,
        "    const distance = mover.speedUnitsPerSecond * this._seconds;",
        "    position.x += this._stepX * distance;",
        "    position.y += this._stepY * distance;",
        "};",
    ],
};

const SPIN_BODY: ScriptBody = {
    coreImports: [SYSTEM_GROUP],
    imports: [
        `import {MS_PER_SECOND, Quaternions, Vec, Vec4} from "@jsengine/engine/math";`,
        `import {LocalRotation} from "@jsengine/engine/translation";`,
    ],
    constants: [`const DEFAULT_RADIANS_PER_SECOND = ${DEFAULT_SPIN_RADIANS_PER_SECOND};`, "const SPIN_AXIS = Vec.alloc3(0, 1, 0);", NO_MOVEMENT_CONSTANT],
    componentFields: ["public radiansPerSecond = DEFAULT_RADIANS_PER_SECOND;"],
    queryComponents: ["LocalRotation"],
    systemGroupOrNone: SYSTEM_GROUP,
    systemFields: [
        `private readonly _spinColumns = {read: {spin: ${SPIN_SCRIPT_NAME}}, write: {rotation: LocalRotation}};`,
        "private readonly _step = Vec4.alloc();",
        "private readonly _turned = Vec4.alloc();",
        SECONDS_FIELD,
    ],
    onCreate: [],
    onUpdate: [
        FRAME_SECONDS,
        "this._spinEntities.stream(this._spinColumns).consume(this.turn);",
    ],
    systemMembers: [
        `private readonly turn = ({spin, rotation}: {readonly spin: Readonly<${SPIN_SCRIPT_NAME}>, readonly rotation: Pick<LocalRotation, "xyzw">}): void => {`,
        "    Quaternions.qFromAxisAngleInto(this._step, SPIN_AXIS, spin.radiansPerSecond * this._seconds);",
        "    rotation.xyzw = Quaternions.qMulInto(this._turned, this._step, rotation.xyzw);",
        "};",
    ],
};

export function playerMovementScript(): ScriptTemplate {
    return scriptTemplate(PLAYER_MOVEMENT_SCRIPT_NAME, PLAYER_MOVEMENT_BODY);
}

export function spinScript(): ScriptTemplate {
    return scriptTemplate(SPIN_SCRIPT_NAME, SPIN_BODY);
}
