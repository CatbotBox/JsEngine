import {FIRST_CLIP_NAME} from "../../engine/animation/frameAnimation";
import {ANIMATION_CLIP_TYPE_NAME} from "../../engine/animation/spriteAnimationSchemas";
import type {EditorFieldTypeDescription, EditorFieldValue} from "../editorProtocol";
import {assetPathOf} from "./fieldValueText";

export interface AnimationClipOption {
    readonly value: string;
    readonly label: string;
}

export const FIRST_CLIP_LABEL = "First clip";
export const MISSING_CLIP_SUFFIX = " (missing)";
export const ANIMATION_FIELD_KEY = "animation";

const SINGLE_PATH = 1;

export function animationClipOptions(names: readonly string[], current: string | undefined): AnimationClipOption[] {
    const options: AnimationClipOption[] = [{value: FIRST_CLIP_NAME, label: FIRST_CLIP_LABEL}, ...names.map(name => ({value: name, label: name}))];
    if (current !== undefined && current !== FIRST_CLIP_NAME && !names.includes(current)) options.push({value: current, label: current + MISSING_CLIP_SUFFIX});
    return options;
}

export function sharedAnimationPath(animationValues: readonly EditorFieldValue[] | undefined): string | undefined {
    if (animationValues === undefined || animationValues.length === 0) return undefined;
    const paths = new Set(animationValues.map(assetPathOf));
    return paths.size === SINGLE_PATH ? [...paths][0] : undefined;
}

export function isAnimationClipField(field: EditorFieldTypeDescription): boolean {
    return field.kind === "string" && field.typeName === ANIMATION_CLIP_TYPE_NAME;
}
