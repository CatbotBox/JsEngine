import type {InputMap, InputMapAction} from "./inputMap";

type FieldRecord = Readonly<Record<string, unknown>>;

const ACTIONS_KEY: keyof InputMap & string = "actions";
const GAMEPAD_BUTTONS_KEY: keyof InputMapAction & string = "gamepadButtons";
const GAMEPAD_AXES_KEY: keyof InputMapAction & string = "gamepadAxes";

function isFieldRecord(value: unknown): value is FieldRecord {
    return typeof value === "object" && value !== null;
}

function isNonEmptyList(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0;
}

function actionBindsGamepad(action: unknown): boolean {
    return isFieldRecord(action) && (isNonEmptyList(action[GAMEPAD_BUTTONS_KEY]) || isNonEmptyList(action[GAMEPAD_AXES_KEY]));
}

export function inputMapFieldsBindGamepad(fields: unknown): boolean {
    if (!isFieldRecord(fields)) return false;
    const actions = fields[ACTIONS_KEY];
    return Array.isArray(actions) && actions.some(actionBindsGamepad);
}
