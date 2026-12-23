import {TextColor} from "../../rendering/textColor";
import {UI_HEADING_FACE, UI_PROSE_FACE} from "../text/textMetrics";

export type UiRichTextFont = "prose" | "heading" | "code";

export const UI_RICH_TEXT_FONTS: Readonly<Record<UiRichTextFont, UiRichTextFont>> = {prose: "prose", heading: "heading", code: "code"};

export const UI_RICH_TEXT_SPAN_TYPE_NAME = "UiRichTextSpan";

export interface UiRichTextSpan {
    readonly text: string;
    readonly font?: UiRichTextFont;
    readonly foreground?: TextColor;
    readonly background?: TextColor;
    readonly link?: string;
}

export function richTextFaceOf(span: UiRichTextSpan): number {
    return span.font === UI_RICH_TEXT_FONTS.heading ? UI_HEADING_FACE : UI_PROSE_FACE;
}

export class UiRichTextSpanFields implements UiRichTextSpan {
    public text = "";
    public font: UiRichTextFont = UI_RICH_TEXT_FONTS.prose;
    public foreground: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.DEFAULT;
    public link: string | undefined = undefined;
}

export function completeRichTextSpan(span: UiRichTextSpan): UiRichTextSpanFields {
    if (span instanceof UiRichTextSpanFields) return span;
    const complete = new UiRichTextSpanFields();
    complete.text = span.text;
    complete.font = span.font ?? complete.font;
    complete.foreground = span.foreground ?? complete.foreground;
    complete.background = span.background ?? complete.background;
    complete.link = span.link;
    return complete;
}
