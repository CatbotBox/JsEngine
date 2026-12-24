import {Resource} from "../../core";
import type {FontFile} from "../../assets/fontFile";
import {WINDOW_LOOK_ROW_PX, WINDOW_LOOK_TEXT_PX} from "./windowLookText";

const NORMAL = "normal";

export class UiFontFaceFile {
    public file: FontFile | undefined = undefined;
    public weight = NORMAL;
    public style = NORMAL;
}

export class UiFontFace {
    public family = "";
    public files: UiFontFaceFile[] = [];
    public fallbackFamilies: string[] = [];
}

export class UiFonts extends Resource {
    public text: UiFontFace | undefined = undefined;
    public heading: UiFontFace | undefined = undefined;
    public code: UiFontFace | undefined = undefined;
    public sizeRows = WINDOW_LOOK_TEXT_PX / WINDOW_LOOK_ROW_PX;
}
