import type {EditorFieldValue} from "../../editorProtocol";
import {ANIMATION_FIELD_KEY, animationClipOptions, sharedAnimationPath} from "../../model/animationClipChoices";
import {stringText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {CompoundDrawer, WHOLE_VALUE_PART} from "./compoundDrawer";
import {plainButton} from "./inspectorDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {pickerDrawer} from "./pickerDrawer";
import type {PickerChoice} from "./pickerDrawer";
import {stringDrawer} from "./textDrawers";

export const CLIP_SEARCH_PLACEHOLDER = "Search clips";
export const CLIP_PICK_TEXT = "▾";

const NO_CLIP_NAMES: readonly string[] = [];

async function clipChoices(context: DrawerContext, values: readonly EditorFieldValue[]): Promise<readonly PickerChoice[]> {
    const path = sharedAnimationPath(context.siblingValues(ANIMATION_FIELD_KEY));
    const names = path === undefined ? undefined : await context.services.animationClipNames(path);
    const shown = shownChoiceOf(values);
    const current = shown.mixed || shown.value === undefined ? undefined : stringText(shown.value);
    return animationClipOptions(names ?? NO_CLIP_NAMES, current);
}

export function animationClipDrawer(context: DrawerContext, nullable: boolean, values: readonly EditorFieldValue[]): InspectorDrawer {
    const text = stringDrawer(context, nullable, values);
    const picker = pickerDrawer(context, {
        placeholder: CLIP_SEARCH_PLACEHOLDER,
        labelOf: () => CLIP_PICK_TEXT,
        choices: shown => clipChoices(context, shown),
    }, values, "clip", [plainButton()]);
    return new CompoundDrawer([{drawer: text, ...WHOLE_VALUE_PART}, {drawer: picker, ...WHOLE_VALUE_PART}]);
}
