import type {UiTextWrap} from "../layout/flexStyle";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiText} from "../node/uiText";
import {completeRichTextSpan} from "./uiRichTextSpan";
import type {UiRichTextSpan, UiRichTextSpanFields} from "./uiRichTextSpan";
import {UiRichTextState} from "./uiRichTextState";

const NO_SPANS: readonly UiRichTextSpanFields[] = [];

export class UiRichText extends UiNodeComponent {
    static override readonly requires = [UiText, UiRichTextState];

    public wrap: UiTextWrap = "word";
    private _spans: readonly UiRichTextSpanFields[] = NO_SPANS;

    public get spans(): readonly UiRichTextSpanFields[] {
        return this._spans;
    }

    public set spans(spans: readonly UiRichTextSpan[]) {
        this._spans = spans.map(completeRichTextSpan);
    }
}
