import {describe, expect, test} from "../../engine/testing/harness";
import {TextColor} from "../../engine/rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../../engine/ui";
import {builtInUiRichTextTheme, UI_RICH_TEXT_SYSTEMS, UiRichText} from "../../engine/ui/richText";
import {fixedWidth, pointerAt, scaled, stepWith} from "../../engine/testing/uiTestRig";
import {cellAt, CellScene, screenArea} from "./testing/cellScene";

const COLUMNS = 30;
const ROWS = 10;
const TEXT_COLUMNS = 14;
const HEADING_SCALE = 1.5;

describe("rich text on the cells backend", () => {
    test("prose and code spans share the cells, each in its colours, and a wrapped link is highlighted on both lines", () => {
        for (const scale of [1, HEADING_SCALE]) {
            const scene = new CellScene(COLUMNS, ROWS, [...UI_INPUT_SYSTEMS, ...UI_RICH_TEXT_SYSTEMS]);
            const spans = [{text: "use "}, {text: "a  b", font: "code", foreground: TextColor.YELLOW, background: TextColor.BLUE}, {text: " or "}, {text: "the guide", link: "guide"}];
            scene.entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans}), fixedWidth(TEXT_COLUMNS), scaled(scale)]);
            const frame = scene.settle(), theme = builtInUiRichTextTheme();
            expect(screenArea(frame, 0, 0, TEXT_COLUMNS, 2)).toEqual(["use a  b or   ", "the guide     "]);
            expect([cellAt(frame, 4, 0), cellAt(frame, 5, 0)].map(({glyph, foreground, background}) => [glyph, foreground, background]))
                .toEqual([["a", TextColor.YELLOW, TextColor.BLUE], [" ", TextColor.YELLOW, TextColor.BLUE]]);
            expect(cellAt(frame, 0, 1).foreground).toBe(theme.linkForeground);
            stepWith(scene.world, [pointerAt("pointerMove", 2, 1)]);
            expect([cellAt(scene.frame(), 8, 1).background, cellAt(scene.frame(), 9, 1).background]).toEqual([theme.hoveredLinkBackground, TextColor.DEFAULT]);
        }
    });
});
