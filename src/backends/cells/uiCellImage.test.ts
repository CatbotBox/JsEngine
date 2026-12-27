import {describe, expect, test} from "../../engine/testing/harness";
import type {EntityManager} from "../../engine/core";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {UiOffset} from "../../engine/ui";
import type {UiImage} from "../../engine/ui";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import {attachChildren, fixedSize} from "../../engine/testing/uiTestRig";
import {createClippedCross, crossImage, filled, offsetBy, pictureOf, startLayout} from "../../engine/testing/uiWidgetScenes";
import {CellKind, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";
import {CellScene} from "./testing/cellScene";

const COLUMNS = 12;
const ROWS = 6;
const IMAGE_X = 2;
const IMAGE_Y = 1;
const WHITE = Color.hex("#fcfcfc");
const HALF_WHITE = Color.hex("#7c7c7c");
const HALF_OPAQUE_TINT = {tint: Color.hex("#00ffcc"), opacity: 0.5};
const HALF_BLOCKS = true;
const AVERAGED = false;
const TOP_LEFT = offsetBy(IMAGE_X, IMAGE_Y);
const HALF_A_CELL_ABOVE_THE_BOTTOM: UiOffset = Object.assign(offsetBy(IMAGE_X, 0), {anchorY: 1});

function render(build: (entityManager: EntityManager) => void, halfBlockCells?: boolean): CellFrame {
    const scene = new CellScene(COLUMNS, ROWS);
    if (halfBlockCells !== undefined) scene.world.resources.insert(Object.assign(new SpriteCellPassSettings(), {halfBlockCells}));
    build(scene.entityManager);
    return scene.settle();
}

function renderCross(halfBlockCells: boolean | undefined, fields: Partial<UiImage> = {}, offset: UiOffset = TOP_LEFT): CellFrame {
    return render(em => em.createEntity("cross", [pictureOf(crossImage(), fields), offset]), halfBlockCells);
}

function halvesAt(frame: CellFrame, x: number, y: number): readonly number[] {
    const index = y * frame.width + x;
    if (frame.kind[index] === CellKind.Rgb) return [frame.rgb[index], frame.rgb[index]];
    if (frame.kind[index] === CellKind.RgbSplit) return [frame.rgbTop[index], frame.rgb[index]];
    return [NO_COLOR, NO_COLOR];
}

function picture(frame: CellFrame, rgb: Color, halfRgbOrNone: Color = NO_COLOR): string[] {
    const symbols = new Map([[`${NO_COLOR},${NO_COLOR}`, "."], [`${halfRgbOrNone},${halfRgbOrNone}`, halfRgbOrNone === NO_COLOR ? "." : "+"], [`${rgb},${rgb}`, "#"], [`${rgb},${NO_COLOR}`, "▀"], [`${NO_COLOR},${rgb}`, "▄"]]);
    const rows = Array.from({length: ROWS}, (_, y) => Array.from({length: COLUMNS}, (_, x) => symbols.get(String(halvesAt(frame, x, y))) ?? "?").join(""));
    return rows.map(row => row.replace(/\.+$/, ""));
}

describe("UiCellPassSystem images", () => {
    test("an image draws two sprite rows per cell from its content box's top-left, with or without sprite settings", () => {
        for (const settings of [HALF_BLOCKS, undefined]) expect(picture(renderCross(settings), WHITE)).toEqual(["", "..▄#▄", "...▀", "", "", ""]);
    });

    test("an image whose top falls mid-cell draws every row, its first row in the lower half of that cell", () => {
        expect(picture(renderCross(HALF_BLOCKS, {}, HALF_A_CELL_ABOVE_THE_BOTTOM), WHITE)).toEqual(["", "", "", "", "...▄", "..▀#▀"]);
    });

    test("averaged cells give each cell the mean of its two sprite rows, an uncovered half counting as black", () => {
        expect(picture(renderCross(AVERAGED), WHITE, HALF_WHITE)).toEqual(["", "..+#+", "...+", "", "", ""]);
        expect(picture(renderCross(AVERAGED, {}, HALF_A_CELL_ABOVE_THE_BOTTOM), WHITE, HALF_WHITE)).toEqual(["", "", "", "", "...+", "..+#+"]);
    });

    test("half opacity blends the tinted image half over the background", () => {
        expect(picture(renderCross(HALF_BLOCKS, HALF_OPAQUE_TINT), Color.hex("#008064"))).toEqual(["", "..▄#▄", "...▀", "", "", ""]);
        expect(picture(renderCross(AVERAGED, HALF_OPAQUE_TINT), Color.hex("#008064"), Color.hex("#004030"))).toEqual(["", "..+#+", "...+", "", "", ""]);
    });

    test("a clipping parent cuts the image at its edges, down to a half row", () => {
        expect(picture(render(em => createClippedCross(em, TOP_LEFT, 2, 1)), WHITE)).toEqual(["", "..▄#", "", "", "", ""]);
        expect(picture(render(em => createClippedCross(em, TOP_LEFT, 2, 0.5)), WHITE)).toEqual(["", "...▀", "", "", "", ""]);
    });

    test("an image paints over the box behind it, and a later sibling's box paints over the image", () => {
        const frame = render(em => {
            const panel = em.createEntity("panel", [startLayout(), filled(TextColor.BLUE), TOP_LEFT]);
            attachChildren(em, panel, [em.createEntity("cross", [pictureOf(crossImage())]), em.createEntity("cover", [filled(TextColor.RED), fixedSize(1, 1), offsetBy(0, 0)])]);
        });
        const covered = IMAGE_Y * COLUMNS + IMAGE_X;
        expect(halvesAt(frame, IMAGE_X + 1, IMAGE_Y)).toEqual([WHITE, WHITE]);
        expect([frame.kind[covered], frame.background[covered]]).toEqual([CellKind.Text, TextColor.RED]);
    });

    test("cells draw one sprite pixel per column and half row, so neither more pixels per unit nor a stretched size changes the picture", () => {
        const plain = picture(renderCross(HALF_BLOCKS), WHITE);
        const fine = render(em => em.createEntity("fine", [pictureOf(finerSpriteImage(crossImage(), 4)), TOP_LEFT]), HALF_BLOCKS);
        const stretched = render(em => em.createEntity("stretched", [pictureOf(crossImage(), {fit: "stretch"}), TOP_LEFT, fixedSize(6, 3)]), HALF_BLOCKS);
        expect([picture(fine, WHITE), picture(stretched, WHITE)]).toEqual([plain, plain]);
    });
});
