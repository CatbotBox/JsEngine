import {UiNodeComponent} from "../node/uiNodeComponent";

export type UiHitTestMode = "auto" | "always" | "never";

export const UI_HIT_TEST_MODES: Readonly<Record<UiHitTestMode, UiHitTestMode>> = {auto: "auto", always: "always", never: "never"};

export class UiHitTest extends UiNodeComponent {
    public mode: UiHitTestMode = UI_HIT_TEST_MODES.auto;
    public touchReachX = 0;
    public touchReachY = 0;
}
