import {System, Unchanged} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiNumberField} from "./uiNumberField";
import {editsUncommittedText} from "./uiNumberFieldText";
import {numberFieldText, shortNumberText} from "./uiNumberValue";
import {MIXED_VALUE_TEXT} from "../node/uiState";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const SAME_AS_TEXT = "";

export class UiNumberFieldTextSystem extends System {
    private readonly _fields = this.createEntityQuery([UiNumberField, UiTextField, UiTextFieldState]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
    }

    onUpdate() {
        const filter = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, structuralFilter: "additions" as const};
        this._fields.stream({read: {field: UiNumberField}, write: {textField: UiTextField, state: UiTextFieldState}}, filter)
            .consume(({field, state, textField}) => {
                if (editsUncommittedText(textField, state)) return Unchanged;
                const text = field.mixed ? MIXED_VALUE_TEXT : numberFieldText(field.value, field);
                const unfocusedText = field.exact && !field.mixed ? shortNumberText(field.value, field) : SAME_AS_TEXT;
                if (textField.text === text && state.unfocusedText === unfocusedText) return Unchanged;
                textField.text = text;
                state.unfocusedText = unfocusedText;
                return undefined;
            });
    }
}
