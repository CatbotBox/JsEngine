import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_CHECKBOX_SIZE_ROWS = 0.72;
export const DEFAULT_CHECKBOX_CORNER_SHARE = 0.18;
export const DEFAULT_CHECKBOX_BORDER_PX = 1;

export class UiCheckboxTheme extends Resource {
    public markColor: TextColor = TextColor.BLACK;
    public emptyColor: TextColor = TextColor.DEFAULT;
    public sizeRows = DEFAULT_CHECKBOX_SIZE_ROWS;
    public cornerShare = DEFAULT_CHECKBOX_CORNER_SHARE;
    public borderPx = DEFAULT_CHECKBOX_BORDER_PX;
}

let builtInCheckboxTheme: UiCheckboxTheme | undefined;

export function builtInUiCheckboxTheme(): Readonly<UiCheckboxTheme> {
    return builtInCheckboxTheme ??= new UiCheckboxTheme();
}

export function checkboxThemeOf(world: World): Readonly<UiCheckboxTheme> {
    return world.resources.tryGet(UiCheckboxTheme) ?? builtInUiCheckboxTheme();
}

export class UiCheckboxThemeWatch extends UiThemeWatch<UiCheckboxTheme> {
    public constructor() {
        super(builtInUiCheckboxTheme());
    }
}
