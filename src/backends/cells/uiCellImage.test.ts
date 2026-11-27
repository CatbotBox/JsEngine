import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Component, Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {HudElement} from "../../engine/rendering/hudElement";
import {RenderBoundsOffset} from "../../engine/rendering/renderBoundsOffset";
import {ScreenAnchor} from "../../engine/rendering/screenAnchor";
import {TextColor} from "../../engine/rendering/textColor";
import {Sprite} from "../../engine/rendering/2d/sprite";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiBox} from "../../engine/ui/uiBox";
import {UiImage} from "../../engine/ui/uiImage";
import {UiLayout} from "../../engine/ui/uiLayout";
import {UiOffset} from "../../engine/ui/uiOffset";
import {UiSize} from "../../engine/ui/uiSize";
import {CellKind, copyCellFrame, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./cellsUiPasses";
import {CELLS_HUD_SPRITE_PASSES} from "./2d/cellsHudSpritePasses";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";

const COLUMNS = 12;
const ROWS = 6;
const SETTLE_STEPS = 3;
const WHITE_RGB = 0xFFFFFF;
const QUANTISED_WHITE_RGB = 0xFCFCFC;
const TINT_RGB = 0x00FFCC;
const QUANTISED_TINT_RGB = 0x00FCCC;
const IMAGE_X = 2;
const IMAGE_Y = 1;
const HALF_BLOCK = true;
const AVERAGED = false;
const TRANSPARENT = 0;
const HALF_OPAQUE = 0.5;
const CROSS_LIT_CELLS = 4;
const CLIP_WIDTH = 2;
const CLIP_HEIGHT = 1;
const COVER_SIDE = 1;

type DrawnCell = readonly [kind: number, top: number, bottom: number];

const EMPTY: DrawnCell = [CellKind.Background, NO_COLOR, NO_COLOR];

class FrameKeeper implements CellPresenter {
    public lastFrame: CellFrame | undefined;

    public size(): CellPresenterSize {
        return {columns: COLUMNS, rows: ROWS};
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.lastFrame = copyCellFrame(frame);
    }
}

function cross(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": WHITE_RGB});
}

function cellAt(frame: CellFrame, x: number, y: number): DrawnCell {
    const index = y * frame.width + x;
    const kind = frame.kind[index];
    if (kind === CellKind.Rgb) return [kind, frame.rgb[index], frame.rgb[index]];
    if (kind === CellKind.RgbSplit) return [kind, frame.rgbTop[index], frame.rgb[index]];
    if (kind === CellKind.Text) return [kind, frame.background[index], frame.glyph[index]];
    return EMPTY;
}

function allCells(frame: CellFrame): DrawnCell[] {
    const cells: DrawnCell[] = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) cells.push(cellAt(frame, x, y));
    return cells;
}

function uiImage(image: SpriteImage, tint: number = WHITE_RGB, opacity: number = 1): UiImage {
    const component = new UiImage();
    component.image = image;
    component.tint = tint;
    component.opacity = opacity;
    return component;
}

function offset(x: number, y: number): UiOffset {
    return Object.assign(new UiOffset(), {x, y});
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function spriteSettings(halfBlock: boolean): SpriteCellPassSettings {
    const settings = new SpriteCellPassSettings();
    settings.halfBlockCells = halfBlock;
    return settings;
}

function render(build: (entityManager: EntityManager) => void, settings: readonly Component[] = []): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, [...CELLS_HUD_SPRITE_PASSES, ...CELLS_UI_PASSES]);
    world.entityManager.createEntity("camera", [new Camera()]);
    if (settings.length > 0) world.entityManager.createEntity("settings", [...settings]);
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function renderUiCross(halfBlock: boolean, tint: number = WHITE_RGB, opacity: number = 1): CellFrame {
    return render(em => {
        em.createEntity("cross", [uiImage(cross(), tint, opacity), offset(IMAGE_X, IMAGE_Y)]);
    }, [spriteSettings(halfBlock)]);
}

function renderHudCross(halfBlock: boolean, tint: number = WHITE_RGB, opacity: number = 1): CellFrame {
    return render(em => {
        const sprite = new Sprite(cross(), tint);
        sprite.opacity = opacity;
        const anchor = new ScreenAnchor();
        anchor.anchorPosition = "top-left";
        em.createEntity("cross", [sprite, new HudElement(), anchor, Object.assign(new RenderBoundsOffset(), {x: IMAGE_X, y: IMAGE_Y})]);
    }, [spriteSettings(halfBlock)]);
}

describe("UiCellPassSystem images", () => {
    test("a 3x3 cross draws in half-block cells from its content box's top-left, two sprite rows per cell", () => {
        const frame = renderUiCross(HALF_BLOCK);
        const x = IMAGE_X, y = IMAGE_Y;
        expect([cellAt(frame, x, y), cellAt(frame, x + 1, y), cellAt(frame, x + 2, y)]).toEqual([
            [CellKind.RgbSplit, NO_COLOR, QUANTISED_WHITE_RGB],
            [CellKind.Rgb, QUANTISED_WHITE_RGB, QUANTISED_WHITE_RGB],
            [CellKind.RgbSplit, NO_COLOR, QUANTISED_WHITE_RGB],
        ]);
        expect([cellAt(frame, x, y + 1), cellAt(frame, x + 1, y + 1), cellAt(frame, x + 2, y + 1)]).toEqual([
            EMPTY,
            [CellKind.RgbSplit, QUANTISED_WHITE_RGB, NO_COLOR],
            EMPTY,
        ]);
        expect(allCells(frame).filter(cell => cell[0] !== CellKind.Background).length).toBe(CROSS_LIT_CELLS);
    });

    test("without SpriteCellPassSettings the sprite pass defaults apply", () => {
        const frame = render(em => {
            em.createEntity("cross", [uiImage(cross()), offset(IMAGE_X, IMAGE_Y)]);
        });
        expect(allCells(frame)).toEqual(allCells(renderUiCross(HALF_BLOCK)));
    });

    test("tint multiplies the sprite's colour", () => {
        const frame = renderUiCross(HALF_BLOCK, TINT_RGB);
        expect(cellAt(frame, IMAGE_X + 1, IMAGE_Y)).toEqual([CellKind.Rgb, QUANTISED_TINT_RGB, QUANTISED_TINT_RGB]);
    });

    test("opacity 0 draws nothing", () => {
        expect(allCells(renderUiCross(HALF_BLOCK, WHITE_RGB, TRANSPARENT)).every(cell => cell[0] === CellKind.Background)).toBe(true);
    });

    test("a clipping parent cuts the image at its edges", () => {
        const frame = render(em => {
            const layout = new UiLayout();
            layout.clip = true;
            layout.align = "start";
            const size = new UiSize();
            size.widthMode = "fixed";
            size.width = CLIP_WIDTH;
            size.heightMode = "fixed";
            size.height = CLIP_HEIGHT;
            const clipper = em.createEntity("clipper", [layout, size, offset(IMAGE_X, IMAGE_Y)]);
            attach(em, clipper, [em.createEntity("cross", [uiImage(cross())])]);
        });
        expect([cellAt(frame, IMAGE_X, IMAGE_Y), cellAt(frame, IMAGE_X + 1, IMAGE_Y)]).toEqual([
            [CellKind.RgbSplit, NO_COLOR, QUANTISED_WHITE_RGB],
            [CellKind.Rgb, QUANTISED_WHITE_RGB, QUANTISED_WHITE_RGB],
        ]);
        expect(cellAt(frame, IMAGE_X + 2, IMAGE_Y)).toEqual(EMPTY);
        expect(cellAt(frame, IMAGE_X + 1, IMAGE_Y + 1)).toEqual(EMPTY);
    });

    test("an image paints over the box behind it, and a later sibling's box paints over the image", () => {
        const frame = render(em => {
            const layout = new UiLayout();
            layout.align = "start";
            const background = new UiBox();
            background.background = TextColor.BLUE;
            const panel = em.createEntity("panel", [layout, background, offset(IMAGE_X, IMAGE_Y)]);
            const cover = new UiBox();
            cover.background = TextColor.RED;
            const coverSize = new UiSize();
            coverSize.widthMode = "fixed";
            coverSize.width = COVER_SIDE;
            coverSize.heightMode = "fixed";
            coverSize.height = COVER_SIDE;
            attach(em, panel, [em.createEntity("cross", [uiImage(cross())]), em.createEntity("cover", [cover, coverSize, offset(0, 0)])]);
        });
        expect(cellAt(frame, IMAGE_X + 1, IMAGE_Y)).toEqual([CellKind.Rgb, QUANTISED_WHITE_RGB, QUANTISED_WHITE_RGB]);
        expect(cellAt(frame, IMAGE_X, IMAGE_Y)[0]).toBe(CellKind.Text);
        expect(cellAt(frame, IMAGE_X, IMAGE_Y)[1]).toBe(TextColor.RED);
    });

    for (const halfBlock of [HALF_BLOCK, AVERAGED]) {
        test(`at the same top-left a UiImage draws exactly the cells the legacy HUD sprite pass draws (halfBlockCells ${halfBlock})`, () => {
            const legacy = renderHudCross(halfBlock);
            expect(cellAt(legacy, IMAGE_X + 1, IMAGE_Y)[0]).not.toBe(CellKind.Background);
            expect(allCells(renderUiCross(halfBlock))).toEqual(allCells(legacy));
            expect(allCells(renderUiCross(halfBlock, TINT_RGB, HALF_OPAQUE))).toEqual(allCells(renderHudCross(halfBlock, TINT_RGB, HALF_OPAQUE)));
        });
    }
});
