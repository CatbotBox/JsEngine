import type {EditorFieldValue} from "../../editorProtocol";
import {fieldControlButton} from "./blueprintDetailsSections";
import {editorAppLookOf} from "./editorAppLook";
import {fillWidth} from "./inspectorDrawer";
import type {DrawerContext, InspectorDrawer} from "./inspectorDrawer";
import {pickerDrawer} from "./pickerDrawer";
import type {PickerChoice} from "./pickerDrawer";
import {shownLabelOf} from "./referenceDrawers";

export interface BlueprintNamePickerSource {
    readonly placeholder: string;
    readonly emptyLabel: string;

    choices(): readonly PickerChoice[];
}

export const BLUEPRINT_NAME_PICKER = "name";

const NO_NAME = "";

export function blueprintNamePickerDrawer(context: DrawerContext, source: BlueprintNamePickerSource, values: readonly EditorFieldValue[]): InspectorDrawer {
    const labelOfValue = (value: EditorFieldValue): string => typeof value === "string" && value !== NO_NAME ? value : source.emptyLabel;
    return pickerDrawer(context, {
        placeholder: source.placeholder,
        chevronColorOrNone: editorAppLookOf(context.world).chevronColorOrNone,
        labelOf: shown => shownLabelOf(shown, labelOfValue),
        choices: () => Promise.resolve(source.choices()),
    }, values, BLUEPRINT_NAME_PICKER, [fieldControlButton(context.world), fillWidth()]);
}
