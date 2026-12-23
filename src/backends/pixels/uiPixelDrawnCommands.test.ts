import {describe, expect, test} from "../../engine/testing/harness";
import {FAKE_TEXT_METRICS} from "../../engine/testing/fakeTextMetrics";
import {TextColor} from "../../engine/rendering/textColor";
import {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import {UI_HEADING_FACE, UI_PROSE_FACE} from "../../engine/ui/text/textMetrics";
import {UiPixelDrawnCommands} from "./uiPixelDrawnCommands";

const LETTER_A = "a".codePointAt(0)!;
const WIDTH_PX = 80, HEIGHT_PX = 32, PIXELS_PER_UNIT = 8;

function letterIn(face: number): UiDrawList {
    const list = new UiDrawList();
    list.textMetrics = FAKE_TEXT_METRICS;
    list.clear();
    list.beginRoot(1);
    list.clipTo(0, 0, WIDTH_PX, HEIGHT_PX);
    list.beginProseText(0, 0, TextColor.RED, TextColor.DEFAULT, face);
    list.addGlyph(LETTER_A, 1);
    list.finish();
    return list;
}

function redrawsFor(shown: number, next: number): boolean {
    const commands = new UiPixelDrawnCommands(), changed = new SnappedUiRect();
    commands.remember(letterIn(shown), PIXELS_PER_UNIT, WIDTH_PX, HEIGHT_PX);
    expect(commands.changedArea(letterIn(next), PIXELS_PER_UNIT, WIDTH_PX, HEIGHT_PX, changed)).toBe(true);
    return !changed.isEmpty;
}

describe("UiPixelDrawnCommands", () => {
    test("the same letter at the same place is drawn again when its face changes, and only then", () => {
        expect([redrawsFor(UI_PROSE_FACE, UI_HEADING_FACE), redrawsFor(UI_HEADING_FACE, UI_PROSE_FACE), redrawsFor(UI_HEADING_FACE, UI_HEADING_FACE)]).toEqual([true, true, false]);
    });
});
