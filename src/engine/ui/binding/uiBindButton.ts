import {UiButton} from "../controls/uiButton";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiBindButtonState} from "./uiBindButtonState";

export const DEFAULT_BIND_PROMPT = "Press a key or button";
export const DEFAULT_UNKNOWN_PAD_PROMPT = "That pad's layout is unknown";

export class UiBindButton extends UiNodeComponent {
    static override readonly requires = [UiButton, UiBindButtonState];

    public prompt = DEFAULT_BIND_PROMPT;
    public unknownPadPrompt = DEFAULT_UNKNOWN_PAD_PROMPT;
    public takesKeys = true;
    public takesGamepad = true;
    public escapeCancels = true;
}
