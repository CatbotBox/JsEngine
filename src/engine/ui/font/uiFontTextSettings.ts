import {Resource} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {WINDOW_LOOK_ROW_PX, WINDOW_LOOK_TEXT_PX} from "./windowLookText";

export const DEFAULT_UI_FONT_FAMILY = `system-ui, "Segoe UI", sans-serif`;
export const DEFAULT_UI_FONT_SIZE_ROWS = WINDOW_LOOK_TEXT_PX / WINDOW_LOOK_ROW_PX;

export interface UiFontTextOptions {
    readonly family: string;
    readonly sizeRows: number;
    readonly defaultForeground?: TextColor;
    readonly headingFamily?: string;
    readonly codeFamily?: string;
}

export class UiFontTextSettings extends Resource implements UiFontTextOptions {
    public family = DEFAULT_UI_FONT_FAMILY;
    public sizeRows = DEFAULT_UI_FONT_SIZE_ROWS;
    public defaultForeground: TextColor = TextColor.DEFAULT;
    public headingFamily: string | undefined = undefined;
    public codeFamily: string | undefined = undefined;
}
