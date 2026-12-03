import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiTextField} from "../textField/uiTextField";
import {UiTextAreaState} from "./uiTextAreaState";

export class UiTextArea extends UiNodeComponent {
    static override readonly requires = [UiTextField, UiTextAreaState];
}
