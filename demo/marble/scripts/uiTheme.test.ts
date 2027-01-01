import {describe, expect, test} from "@jsengine/engine/testing";
import {TextColor} from "@jsengine/engine/rendering";
import {UI_LOOKS} from "@jsengine/engine/ui";
import {MarbleUiStyle} from "../generated/resources";
import {buttonThemeFor} from "./uiTheme";

const FILL = TextColor.rgb(24, 35, 63);
const SELECTED_FILL = TextColor.rgb(255, 207, 107);
const PADDING_ROWS = 0.25;

function styleWithFills(): MarbleUiStyle {
    const style = new MarbleUiStyle();
    Object.assign(style.button, {fill: FILL, selectedFill: SELECTED_FILL, paddingRows: PADDING_ROWS});
    return style;
}

describe("buttonThemeFor", () => {
    test("fills and pads every button in a window", () => {
        const theme = buttonThemeFor(styleWithFills(), UI_LOOKS.window);
        expect(theme.background).toBe(FILL);
        expect(theme.disabledBackground).toBe(FILL);
        expect(theme.paddingY).toBe(PADDING_ROWS);
    });

    test("leaves plain terminal buttons one unfilled row high", () => {
        const theme = buttonThemeFor(styleWithFills(), UI_LOOKS.terminal);
        expect(theme.background).toBe(TextColor.DEFAULT);
        expect(theme.paddingY).toBe(0);
    });

    test("marks the selected button with the accent in both looks", () => {
        for (const look of [UI_LOOKS.window, UI_LOOKS.terminal]) expect(buttonThemeFor(styleWithFills(), look).focusedBackground).toBe(SELECTED_FILL);
    });
});
