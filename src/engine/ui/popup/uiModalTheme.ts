import {Resource} from "../../core";
import type {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {UiThemeWatch} from "../uiThemeWatch";

export const DEFAULT_MODAL_PADDING_X = 1;
export const DEFAULT_MODAL_GAP = 1;

export const UI_MODAL_THEME_RESOURCE_NAME = "UiModalTheme";

export class UiModalTheme extends Resource {
    public backdrop: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius = 0;
    public paddingX = DEFAULT_MODAL_PADDING_X;
    public paddingY = 0;
    public gap = DEFAULT_MODAL_GAP;
}

let builtInModalTheme: UiModalTheme | undefined;

export function builtInUiModalTheme(): Readonly<UiModalTheme> {
    return builtInModalTheme ??= new UiModalTheme();
}

export function modalThemeOf(world: World): Readonly<UiModalTheme> {
    return world.resources.tryGet(UiModalTheme) ?? builtInUiModalTheme();
}

export class UiModalThemeWatch extends UiThemeWatch<UiModalTheme> {
    public constructor() {
        super(builtInUiModalTheme());
    }
}
