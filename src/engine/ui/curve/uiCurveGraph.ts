import type {EaseCurve} from "../../animation/easeCurve";
import {TextColor} from "../../rendering/textColor";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLines} from "../lines/uiLines";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiCurveGraphState} from "./uiCurveGraphState";

export class UiCurveGraph extends UiNodeComponent {
    static override readonly requires = [UiLines, UiInteractable, UiFocusable, UiCurveGraphState];

    public curve: EaseCurve | undefined;
    public curveColor: TextColor = TextColor.BRIGHT_CYAN;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
    public guideColor: TextColor = TextColor.BRIGHT_BLACK;
    public keyColor: TextColor = TextColor.WHITE;
    public selectedKeyColor: TextColor = TextColor.BRIGHT_YELLOW;
    public handleColor: TextColor = TextColor.YELLOW;
}
