import {Resource} from "../../core";
import {TextColor} from "../../rendering/textColor";

export const UI_TREE_THEME_RESOURCE_NAME = "UiTreeTheme";

export class UiTreeTheme extends Resource {
    public disclosureColor: TextColor = TextColor.DEFAULT;
    public dropOntoBackground: TextColor = TextColor.CYAN;
    public dropLineColor: TextColor = TextColor.BRIGHT_MAGENTA;
    public renameBackground: TextColor = TextColor.BLACK;
}

let builtInTreeTheme: UiTreeTheme | undefined;

export function builtInUiTreeTheme(): Readonly<UiTreeTheme> {
    return builtInTreeTheme ??= new UiTreeTheme();
}
