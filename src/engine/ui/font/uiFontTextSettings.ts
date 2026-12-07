import {Resource} from "../../core";
import {TextColor} from "../../rendering/textColor";

const WINDOW_LOOK_TEXT_PX = 13;
const WINDOW_LOOK_ROW_PX = 18;

export const DEFAULT_UI_FONT_FAMILY = `system-ui, "Segoe UI", sans-serif`;
export const DEFAULT_UI_FONT_SIZE_ROWS = WINDOW_LOOK_TEXT_PX / WINDOW_LOOK_ROW_PX;

export interface UiFontTextOptions {
    readonly family: string;
    readonly sizeRows: number;
    readonly defaultForeground?: TextColor;
}

export class UiFontTextSettings extends Resource implements UiFontTextOptions {
    public family = DEFAULT_UI_FONT_FAMILY;
    public sizeRows = DEFAULT_UI_FONT_SIZE_ROWS;
    public defaultForeground: TextColor = TextColor.DEFAULT;
}
