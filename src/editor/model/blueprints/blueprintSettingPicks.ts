import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {graphPaletteOf} from "./blueprintGraphPalette";
import {settingRowOf} from "./blueprintLayout";
import type {BlueprintLiteralTarget} from "./blueprintLiteralEdits";
import {settingChoicesOf, settingTextOf} from "./blueprintNodeSettings";
import type {BlueprintSettingChoice} from "./blueprintNodeSettings";

export interface BlueprintSettingTarget {
    readonly nodeId: string;
    readonly setting: string;
}

export type BlueprintNodeFieldTarget = BlueprintLiteralTarget | BlueprintSettingTarget;

export interface BlueprintPickableSetting {
    readonly target: BlueprintSettingTarget;
    readonly text: string;
    readonly choices: readonly BlueprintSettingChoice[];
}

export function isSettingTarget(target: BlueprintNodeFieldTarget): target is BlueprintSettingTarget {
    return "setting" in target;
}

function settingOrNoneOf(target: BlueprintNodeFieldTarget | undefined): string | undefined {
    return target !== undefined && isSettingTarget(target) ? target.setting : undefined;
}

function pinOrNoneOf(target: BlueprintNodeFieldTarget | undefined): string | undefined {
    return target !== undefined && !isSettingTarget(target) ? target.pin : undefined;
}

export function sameFieldTarget(left: BlueprintNodeFieldTarget | undefined, right: BlueprintNodeFieldTarget | undefined): boolean {
    return left?.nodeId === right?.nodeId && pinOrNoneOf(left) === pinOrNoneOf(right) && settingOrNoneOf(left) === settingOrNoneOf(right);
}

export function pickableSettingOf(editor: BlueprintGraphEditing, target: BlueprintSettingTarget): BlueprintPickableSetting | undefined {
    const node = editor.layout?.byId.get(target.nodeId);
    if (node === undefined || settingRowOf(node, target.setting) === undefined) return undefined;
    const choices = settingChoicesOf(graphPaletteOf(editor), node.type, target.setting);
    const stored = editor.document?.nodes.find(candidate => candidate.id === target.nodeId)?.values[target.setting];
    return choices.length === 0 ? undefined : {target, text: settingTextOf(stored), choices};
}
