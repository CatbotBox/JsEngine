import type {UiTextField} from "./uiTextField";
import type {UiTextFieldState} from "./uiTextFieldState";

export type CommittedFieldState = Readonly<Pick<UiTextFieldState, "syncedText" | "committedText">>;

export function editsUncommittedText(field: Readonly<Pick<UiTextField, "text">>, state: CommittedFieldState): boolean {
    return field.text === state.syncedText && field.text !== state.committedText;
}
