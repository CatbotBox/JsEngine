import {describe, expect, test} from "../../testing/harness";
import {TextColor} from "../../rendering/textColor";
import {UiBox, uiBoxBackground, uiBoxBorderColor, uiBoxDrawsInAnyState} from "./uiBox";
import {NO_UI_STATE, UI_STATE_DISABLED, UI_STATE_FOCUS_VISIBLE, UI_STATE_FOCUSED, UI_STATE_HOVERED, UI_STATE_PRESSED} from "./uiState";

const KEYBOARD_FOCUSED = UI_STATE_FOCUSED | UI_STATE_FOCUS_VISIBLE;

function styledBox(): UiBox {
    const box = new UiBox();
    box.background = TextColor.BLACK;
    box.hoveredBackground = TextColor.BRIGHT_BLACK;
    box.pressedBackground = TextColor.BLUE;
    box.focusedBackground = TextColor.MAGENTA;
    box.disabledBackground = TextColor.RED;
    box.border = "single";
    box.borderColor = TextColor.WHITE;
    box.focusedBorderColor = TextColor.BRIGHT_YELLOW;
    return box;
}

describe("UiBox state colours", () => {
    test("disabled beats pressed, pressed beats hovered, hovered beats visible focus, visible focus beats normal", () => {
        const box = styledBox();
        expect(uiBoxBackground(box, KEYBOARD_FOCUSED | UI_STATE_HOVERED | UI_STATE_PRESSED | UI_STATE_DISABLED)).toBe(TextColor.RED);
        expect(uiBoxBackground(box, KEYBOARD_FOCUSED | UI_STATE_HOVERED | UI_STATE_PRESSED)).toBe(TextColor.BLUE);
        expect(uiBoxBackground(box, KEYBOARD_FOCUSED | UI_STATE_HOVERED)).toBe(TextColor.BRIGHT_BLACK);
        expect(uiBoxBackground(box, KEYBOARD_FOCUSED)).toBe(TextColor.MAGENTA);
        expect(uiBoxBackground(box, NO_UI_STATE)).toBe(TextColor.BLACK);
    });

    test("focus without the ring keeps the normal colours, and the ring is the focused border colour", () => {
        const box = styledBox();
        expect([uiBoxBackground(box, UI_STATE_FOCUSED), uiBoxBorderColor(box, UI_STATE_FOCUSED)]).toEqual([TextColor.BLACK, TextColor.WHITE]);
        expect(uiBoxBorderColor(box, KEYBOARD_FOCUSED)).toBe(TextColor.BRIGHT_YELLOW);
        expect(uiBoxBorderColor(box, KEYBOARD_FOCUSED | UI_STATE_HOVERED)).toBe(TextColor.BRIGHT_YELLOW);
    });

    test("an unset state colour falls back to the next state down, and a box with only a focused background still draws", () => {
        const box = new UiBox();
        box.focusedBackground = TextColor.MAGENTA;
        expect(uiBoxBackground(box, KEYBOARD_FOCUSED | UI_STATE_HOVERED)).toBe(TextColor.MAGENTA);
        expect(uiBoxDrawsInAnyState(box)).toBe(true);
        expect(uiBoxDrawsInAnyState(new UiBox())).toBe(false);
    });
});
