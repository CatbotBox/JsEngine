import {Resource} from "../../core";

export const DEFAULT_UI_FONT_FAMILY = "sans-serif";
export const DEFAULT_UI_FONT_SIZE_ROWS = 0.75;

export interface UiFontTextOptions {
    readonly family: string;
    readonly sizeRows: number;
}

export class UiFontTextSettings extends Resource implements UiFontTextOptions {
    public family = DEFAULT_UI_FONT_FAMILY;
    public sizeRows = DEFAULT_UI_FONT_SIZE_ROWS;
}
