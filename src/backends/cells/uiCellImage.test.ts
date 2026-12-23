import {describe, expect, test} from "../../engine/testing/harness";
import {finerSpriteImage} from "../../engine/testing/finerSpriteImage";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {World} from "../../engine/core/world";
import type {Entity, EntityManager, Resource} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {UiBox} from "../../engine/ui/node/uiBox";
import type {UiContentBox} from "../../engine/ui/node/uiContentBox";
import {UiContentDrawers} from "../../engine/ui/node/uiContentDrawers";
import type {UiContentDrawer} from "../../engine/ui/node/uiContentDrawers";
import type {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {UiImage} from "../../engine/ui/node/uiImage";
import {NOT_IN_TREE} from "../../engine/ui/node/uiTreeIndex";
import type {UiTreeIndex} from "../../engine/ui/node/uiTreeIndex";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiSize} from "../../engine/ui/node/uiSize";
import {CellKind, copyCellFrame, NO_COLOR} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./cellsUiPasses";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";

const COLUMNS = 12;
const ROWS = 6;
const SETTLE_STEPS = 3;
const WHITE_RGB = 0xFFFFFF;
const QUANTISED_WHITE_RGB = 0xFCFCFC;
const TINT_RGB = 0x00FFCC;
const QUANTISED_TINT_RGB = 0x00FCCC;
const AVERAGED_HALF_WHITE_RGB = 0x7C7C7C;
const HALF_OPAQUE_TINT_RGB = 0x008064;
const AVERAGED_HALF_OPAQUE_TINT_RGB = 0x004030;
const IMAGE_X = 2;
const IMAGE_Y = 1;
const HALF_BLOCK = true;
const AVERAGED = false;
const TRANSPARENT = 0;
const HALF_OPAQUE = 0.5;
const CROSS_LIT_CELLS = 4;
const FINE_PIXELS_PER_UNIT = 4;
const CLIP_WIDTH = 2;
const CLIP_HEIGHT = 1;
const COVER_SIDE = 1;
const HALF_CELL_CLIP_HEIGHT = 0.5;
const TOP_ANCHOR = 0;
const BOTTOM_ANCHOR = 1;
const HALF_CELL_TOP_ROW = ROWS - 2;
const STRETCHED_COLUMNS = 6;
const STRETCHED_ROWS = 3;

interface CrossPlacement {
    readonly uiAnchorY: number;
    readonly uiY: number;
}

const TOP_LEFT: CrossPlacement = {uiAnchorY: TOP_ANCHOR, uiY: IMAGE_Y};
const BOTTOM_LEFT_HALF_CELL: CrossPlacement = {uiAnchorY: BOTTOM_ANCHOR, uiY: 0};

type DrawnCell = readonly [kind: number, top: number, bottom: number];
type LitCell = readonly [x: number, y: number, cell: DrawnCell];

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

function litCells(frame: CellFrame): LitCell[] {
    const lit: LitCell[] = [];
    for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLUMNS; x++) {
            const cell = cellAt(frame, x, y);
            if (cell[0] !== CellKind.Background) lit.push([x, y, cell]);
        }
    }
    return lit;
}

function rgbCell(rgb: number): DrawnCell {
    return [CellKind.Rgb, rgb, rgb];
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

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width, heightMode: "fixed", height});
}

class StretchedCrossDrawer implements UiContentDrawer {
    private readonly _cross = cross();
    private _node = NOT_IN_TREE;

    public constructor(private readonly _entity: Entity) {
    }

    public changedSince(): boolean {
        return true;
    }

    public gather(index: UiTreeIndex): void {
        this._node = index.indexOf(this._entity);
    }

    public hasContent(node: number): boolean {
        return node === this._node;
    }

    public emit(list: UiDrawList, _node: number, _stateBits: number, content: UiContentBox): void {
        list.image(content.left, content.top, this._cross, WHITE_RGB, 1, content.width, content.height);
    }
}

function spriteSettings(halfBlock: boolean): SpriteCellPassSettings {
    const settings = new SpriteCellPassSettings();
    settings.halfBlockCells = halfBlock;
    return settings;
}

function render(build: (entityManager: EntityManager) => void, settings: readonly Resource[] = []): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, CELLS_UI_PASSES);
    world.entityManager.createEntity("camera", [new Camera()]);
    for (const resource of settings) world.resources.insert(resource);
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function renderUiCross(halfBlock: boolean, tint: number = WHITE_RGB, opacity: number = 1, placement: CrossPlacement = TOP_LEFT): CellFrame {
    return render(em => {
        const placed = Object.assign(offset(IMAGE_X, placement.uiY), {anchorY: placement.uiAnchorY});
        em.createEntity("cross", [uiImage(cross(), tint, opacity), placed]);
    }, [spriteSettings(halfBlock)]);
}

function renderClippedCross(clipHeight: number): CellFrame {
    return render(em => {
        const layout = new UiLayout();
        layout.clip = true;
        layout.align = "start";
        const size = new UiSize();
        size.widthMode = "fixed";
        size.width = CLIP_WIDTH;
        size.heightMode = "fixed";
        size.height = clipHeight;
        const clipper = em.createEntity("clipper", [layout, size, offset(IMAGE_X, IMAGE_Y)]);
        attach(em, clipper, [em.createEntity("cross", [uiImage(cross())])]);
    });
}

describe("UiCellPassSystem images", () => {
    test("an image with more pixels per unit covers the same cells as the plain one", () => {
        const drawn = (image: SpriteImage) => render(em => {
            em.createEntity("cross", [uiImage(image), offset(IMAGE_X, IMAGE_Y)]);
        }, [spriteSettings(HALF_BLOCK)]);
        expect(drawn(finerSpriteImage(cross(), FINE_PIXELS_PER_UNIT))).toEqual(drawn(cross()));
    });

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

    test("an image whose top falls mid-cell draws every row, its first row in the lower half of that cell", () => {
        const frame = renderUiCross(HALF_BLOCK, WHITE_RGB, 1, BOTTOM_LEFT_HALF_CELL);
        const x = IMAGE_X, y = HALF_CELL_TOP_ROW;
        expect([cellAt(frame, x, y), cellAt(frame, x + 1, y), cellAt(frame, x + 2, y)]).toEqual([
            EMPTY,
            [CellKind.RgbSplit, NO_COLOR, QUANTISED_WHITE_RGB],
            EMPTY,
        ]);
        expect([cellAt(frame, x, y + 1), cellAt(frame, x + 1, y + 1), cellAt(frame, x + 2, y + 1)]).toEqual([
            [CellKind.RgbSplit, QUANTISED_WHITE_RGB, NO_COLOR],
            [CellKind.Rgb, QUANTISED_WHITE_RGB, QUANTISED_WHITE_RGB],
            [CellKind.RgbSplit, QUANTISED_WHITE_RGB, NO_COLOR],
        ]);
        expect(allCells(frame).filter(cell => cell[0] !== CellKind.Background).length).toBe(CROSS_LIT_CELLS);
    });

    test("a clipping parent whose edge falls mid-cell cuts the image at that half-row", () => {
        const frame = renderClippedCross(HALF_CELL_CLIP_HEIGHT);
        expect([cellAt(frame, IMAGE_X, IMAGE_Y), cellAt(frame, IMAGE_X + 1, IMAGE_Y)]).toEqual([
            EMPTY,
            [CellKind.RgbSplit, QUANTISED_WHITE_RGB, NO_COLOR],
        ]);
        expect(allCells(frame).filter(cell => cell[0] !== CellKind.Background).length).toBe(1);
    });

    test("a clipping parent cuts the image at its edges", () => {
        const frame = renderClippedCross(CLIP_HEIGHT);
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

    test("averaged cells give each cell the mean of its two sprite rows, an uncovered half counting as black", () => {
        expect(litCells(renderUiCross(AVERAGED))).toEqual([
            [IMAGE_X, IMAGE_Y, rgbCell(AVERAGED_HALF_WHITE_RGB)],
            [IMAGE_X + 1, IMAGE_Y, rgbCell(QUANTISED_WHITE_RGB)],
            [IMAGE_X + 2, IMAGE_Y, rgbCell(AVERAGED_HALF_WHITE_RGB)],
            [IMAGE_X + 1, IMAGE_Y + 1, rgbCell(AVERAGED_HALF_WHITE_RGB)],
        ]);
    });

    test("averaged cells anchored to the bottom at a half-cell edge start the image in the lower half of its first cell", () => {
        expect(litCells(renderUiCross(AVERAGED, WHITE_RGB, 1, BOTTOM_LEFT_HALF_CELL))).toEqual([
            [IMAGE_X + 1, HALF_CELL_TOP_ROW, rgbCell(AVERAGED_HALF_WHITE_RGB)],
            [IMAGE_X, HALF_CELL_TOP_ROW + 1, rgbCell(AVERAGED_HALF_WHITE_RGB)],
            [IMAGE_X + 1, HALF_CELL_TOP_ROW + 1, rgbCell(QUANTISED_WHITE_RGB)],
            [IMAGE_X + 2, HALF_CELL_TOP_ROW + 1, rgbCell(AVERAGED_HALF_WHITE_RGB)],
        ]);
    });

    test("half opacity blends the tinted image half over the background", () => {
        expect(litCells(renderUiCross(HALF_BLOCK, TINT_RGB, HALF_OPAQUE))).toEqual([
            [IMAGE_X, IMAGE_Y, [CellKind.RgbSplit, NO_COLOR, HALF_OPAQUE_TINT_RGB]],
            [IMAGE_X + 1, IMAGE_Y, rgbCell(HALF_OPAQUE_TINT_RGB)],
            [IMAGE_X + 2, IMAGE_Y, [CellKind.RgbSplit, NO_COLOR, HALF_OPAQUE_TINT_RGB]],
            [IMAGE_X + 1, IMAGE_Y + 1, [CellKind.RgbSplit, HALF_OPAQUE_TINT_RGB, NO_COLOR]],
        ]);
        expect(litCells(renderUiCross(AVERAGED, TINT_RGB, HALF_OPAQUE))).toEqual([
            [IMAGE_X, IMAGE_Y, rgbCell(AVERAGED_HALF_OPAQUE_TINT_RGB)],
            [IMAGE_X + 1, IMAGE_Y, rgbCell(HALF_OPAQUE_TINT_RGB)],
            [IMAGE_X + 2, IMAGE_Y, rgbCell(AVERAGED_HALF_OPAQUE_TINT_RGB)],
            [IMAGE_X + 1, IMAGE_Y + 1, rgbCell(AVERAGED_HALF_OPAQUE_TINT_RGB)],
        ]);
    });

    test("cells draws an image one sprite pixel per column and half row, so an explicit width and height never resize it", () => {
        const stretched = render(em => {
            const entity = em.createEntity("stretched", [offset(IMAGE_X, IMAGE_Y), fixedSize(STRETCHED_COLUMNS, STRETCHED_ROWS)]);
            em.world.resources.getOrCreate(UiContentDrawers).add(new StretchedCrossDrawer(entity));
        });
        const plain = render(em => {
            em.createEntity("cross", [uiImage(cross(), WHITE_RGB, 1), offset(IMAGE_X, IMAGE_Y)]);
        });
        expect(litCells(stretched)).toEqual(litCells(plain));
    });
});
