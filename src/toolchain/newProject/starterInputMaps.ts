import {DEFAULT_GAMEPAD_AXIS_THRESHOLD, INPUT_MAP_RESOURCE_NAME} from "../../engine/input/inputMap";
import {dataAssetDocumentText, newDataAssetDocument} from "../../engine/scene/dataAssetDocument";
import type {SceneJsonObject} from "../../engine/scene/sceneDocument";

export const STARTER_INPUT_MAP_FILE = "assets/input.asset.json";

type AxisDirection = "Negative" | "Positive";

interface StarterAction {
    readonly name: string;
    readonly keys: readonly string[];
    readonly chords?: readonly SceneJsonObject[];
    readonly gamepadButtons?: readonly string[];
    readonly stick?: {readonly axis: string, readonly direction: AxisDirection};
}

const CTRL_C: SceneJsonObject = {key: "C", ctrl: true, alt: false, shift: false, meta: false};

const QUIT_ACTION: StarterAction = {name: "quit", keys: ["Escape"], chords: [CTRL_C]};

const MOVEMENT_ACTIONS: readonly StarterAction[] = [
    {name: "moveUp", keys: ["Up", "W"], gamepadButtons: ["DPadUp"], stick: {axis: "LeftY", direction: "Negative"}},
    {name: "moveDown", keys: ["Down", "S"], gamepadButtons: ["DPadDown"], stick: {axis: "LeftY", direction: "Positive"}},
    {name: "moveLeft", keys: ["Left", "A"], gamepadButtons: ["DPadLeft"], stick: {axis: "LeftX", direction: "Negative"}},
    {name: "moveRight", keys: ["Right", "D"], gamepadButtons: ["DPadRight"], stick: {axis: "LeftX", direction: "Positive"}},
];

function actionFields(action: StarterAction): SceneJsonObject {
    const axes = action.stick === undefined ? [] : [{...action.stick, threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}];
    return {name: action.name, keys: [...action.keys], chords: [...action.chords ?? []], buttons: [], gamepadButtons: [...action.gamepadButtons ?? []], gamepadAxes: axes, taps: false};
}

function inputMapText(actions: readonly StarterAction[]): string {
    return dataAssetDocumentText(newDataAssetDocument(INPUT_MAP_RESOURCE_NAME, {actions: actions.map(actionFields)}));
}

export function movementInputMapText(): string {
    return inputMapText([...MOVEMENT_ACTIONS, QUIT_ACTION]);
}

export function quitOnlyInputMapText(): string {
    return inputMapText([QUIT_ACTION]);
}
