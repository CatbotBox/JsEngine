import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, drawnCommandsOf, drawnTextsOf, fixedSize} from "../../testing/uiTestRig";
import {MapTreeSource, shownTreeRow} from "./treeTestRig";
import type {Entity, EntityManager, World} from "../../core";
import {Color} from "../../rendering/color";
import {SpriteImage} from "../../rendering/2d/spriteImage";
import {TextColor} from "../../rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_DRAW_FILL, UI_DRAW_IMAGE, UI_DRAW_TEXT, UiDrawList} from "../node/uiDrawList";
import {UiContentBox} from "../node/uiContentBox";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiList} from "./uiList";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {TREE_COLLAPSED_GLYPH, TREE_EXPANDED_GLYPH} from "./uiTreeRowDrawer";
import type {UiTreeRowBadge} from "./uiTreeRowBadge";
import {UiTreeSources} from "./uiTreeSources";
import {UiTreeTheme} from "./uiTreeTheme";
import {TREE_DISCLOSURE_COLUMNS, UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeRenameSystem";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_WIDTH = 30;
const VIEW_ROWS = 6;
const SETTLE_STEPS = 5;
const BADGE_RGB = Color.hex("#5a4a1f");
const BADGE_TEXT_RGB = Color.hex("#e8edf5");
const OTHER_BADGE_RGB = Color.hex("#1f4a6b");
const FOLDER_BADGE: UiTreeRowBadge = {text: "DIR", foreground: TextColor.packedRgb(BADGE_TEXT_RGB), background: TextColor.packedRgb(BADGE_RGB)};
const BADGE_THEME: Partial<UiTreeTheme> = {badgePaddingX: 0.5, badgeMinWidth: 5, badgeGap: 0.75, badgeInsetY: 0.125, badgeCornerRadius: 0.25};
const BADGE_WIDTH = 5;
const WIDER_GAP = 2;
const FRACTIONAL_INDENT = 1.5;
const NARROW_DISCLOSURE = 1.25;
const HALF = 0.5;
const PADDED_SIDES = 2;
const DIR_GLYPHS = 3;
const TEXT_ROW = 1;
const ICONS_DEPTH = 2;
const PICTURE_PX = 2;
const RGBA_CHANNELS = 4;
const WHITE = 255;
const PICTURE_RGBA = new Uint8Array(PICTURE_PX * PICTURE_PX * RGBA_CHANNELS).fill(WHITE);
const PICTURE_TINT = Color.hex("#e0a84a");
const PICTURE_WIDTH = 2;
const PICTURE_HEIGHT = 0.75;

const TREE: ReadonlyMap<UiTreeKey, readonly UiTreeKey[]> = new Map<UiTreeKey, readonly UiTreeKey[]>([
    ["assets", ["images", "sounds"]],
    ["images", ["icons"]],
]);
const ROOTS: readonly UiTreeKey[] = ["assets", "readme"];

function placedOf(list: UiDrawList, kind: number, color: TextColor): readonly number[][] {
    return drawnCommandsOf(list).filter(command => command.kind === kind && command.color === (color as number)).map(({x, y, width, height}) => [x, y, width, height]);
}

class BadgedTreeSource extends MapTreeSource {
    public badges = new Map<UiTreeKey, UiTreeRowBadge>([["assets", FOLDER_BADGE], ["images", FOLDER_BADGE], ["icons", FOLDER_BADGE]]);

    public badgeOf(_view: Entity, key: UiTreeKey): UiTreeRowBadge | undefined {
        return this.badges.get(key);
    }
}

describe("tree row badges", () => {
    let world: World;
    let entityManager: EntityManager;
    let view: Entity;
    let source: BadgedTreeSource;

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    function createView(fields: Partial<UiTreeView> = {}): void {
        const size = fixedSize(VIEW_WIDTH, VIEW_ROWS);
        view = entityManager.createEntity("folders", [Object.assign(new UiTreeView(), fields), new UiList(), size]);
        settle();
    }

    function contentLeftOf(key: UiTreeKey): number {
        return measuredContentOf(entityManager, shownTreeRow(world, view, key), new UiContentBox()).left;
    }

    function textLeftOf(key: UiTreeKey): number {
        return contentLeftOf(key) + componentOf(entityManager, shownTreeRow(world, view, key), UiText).leadingColumns;
    }

    function drawList(): UiDrawList {
        return world.resources.get(UiDrawList);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        source = new BadgedTreeSource(() => view, ROOTS, TREE);
        world.resources.getOrCreate(UiTreeSources).add(source);
        world.resources.insert(Object.assign(new UiTreeTheme(), BADGE_THEME));
    });

    test("a badge sits after the disclosure, at least the theme's width, and pushes the label right by its width and the gap", () => {
        createView();
        const assets = componentOf(entityManager, shownTreeRow(world, view, "assets"), UiText);
        const images = componentOf(entityManager, shownTreeRow(world, view, "images"), UiText);
        const readme = componentOf(entityManager, shownTreeRow(world, view, "readme"), UiText);
        const gap = BADGE_THEME.badgeGap!;
        expect([assets.leadingColumns, images.leadingColumns, readme.leadingColumns]).toEqual([
            TREE_DISCLOSURE_COLUMNS + BADGE_WIDTH + gap,
            new UiTreeView().indentColumns + TREE_DISCLOSURE_COLUMNS + BADGE_WIDTH + gap,
            TREE_DISCLOSURE_COLUMNS,
        ]);
    });

    test("the badge draws a rounded fill inset from the row's top and bottom, and its text centred in the fill", () => {
        createView();
        const left = contentLeftOf("assets") + TREE_DISCLOSURE_COLUMNS, top = componentOf(entityManager, shownTreeRow(world, view, "assets"), UiRect).y;
        const insetY = BADGE_THEME.badgeInsetY!;
        const fills = placedOf(drawList(), UI_DRAW_FILL, FOLDER_BADGE.background);
        expect(fills[0]).toEqual([left, top + insetY, BADGE_WIDTH, TEXT_ROW - PADDED_SIDES * insetY]);
        expect(drawList().cornerRadii[drawList().colors.indexOf(FOLDER_BADGE.background as number)]).toBe(BADGE_THEME.badgeCornerRadius!);
        const texts = placedOf(drawList(), UI_DRAW_TEXT, FOLDER_BADGE.foreground);
        expect(texts[0]).toEqual([left + (BADGE_WIDTH - DIR_GLYPHS) * HALF, top, DIR_GLYPHS, TEXT_ROW]);
        expect(fills.length).toBe(texts.length);
    });

    test("a badge that only grows its padding beyond the minimum widens the fill", () => {
        world.resources.insert(Object.assign(new UiTreeTheme(), {...BADGE_THEME, badgeMinWidth: 0, badgePaddingX: 1}));
        createView();
        const fills = placedOf(drawList(), UI_DRAW_FILL, FOLDER_BADGE.background);
        expect(fills[0][2]).toBe(DIR_GLYPHS + PADDED_SIDES);
    });

    test("a new badge from the source's next version and a new theme gap both move the label", () => {
        createView();
        const before = textLeftOf("readme");
        source.badges = new Map([...source.badges, ["readme", {...FOLDER_BADGE, background: TextColor.packedRgb(OTHER_BADGE_RGB)}]]);
        source.version++;
        settle();
        expect(textLeftOf("readme")).toBe(before + BADGE_WIDTH + BADGE_THEME.badgeGap!);
        expect(placedOf(drawList(), UI_DRAW_FILL, TextColor.packedRgb(OTHER_BADGE_RGB)).length).toBe(1);
        world.resources.get(UiTreeTheme).badgeGap = WIDER_GAP;
        settle();
        expect(textLeftOf("readme")).toBe(before + BADGE_WIDTH + WIDER_GAP);
    });

    test("fractional indents and the theme's disclosure width place the disclosure glyph, the badge and the label", () => {
        world.resources.get(UiTreeTheme).disclosureColumns = NARROW_DISCLOSURE;
        createView({indentColumns: FRACTIONAL_INDENT});
        const icons = componentOf(entityManager, shownTreeRow(world, view, "icons"), UiText);
        expect(icons.leadingColumns).toBe(ICONS_DEPTH * FRACTIONAL_INDENT + NARROW_DISCLOSURE + BADGE_WIDTH + BADGE_THEME.badgeGap!);
        const glyphLeft = contentLeftOf("images") + FRACTIONAL_INDENT;
        const list = drawList();
        const glyphs = drawnTextsOf(list).filter(text => text.x === glyphLeft).map(text => text.text.codePointAt(0));
        expect(glyphs.some(glyph => glyph === TREE_EXPANDED_GLYPH || glyph === TREE_COLLAPSED_GLYPH)).toBe(true);
        const badgeFills = placedOf(list, UI_DRAW_FILL, FOLDER_BADGE.background).map(([x]) => x);
        expect(badgeFills.includes(glyphLeft + NARROW_DISCLOSURE)).toBe(true);
    });

    test("a picture badge is as wide as its picture, draws the tinted image centred down the row, and no text", () => {
        const image = SpriteImage.fromPixels(PICTURE_PX, PICTURE_PX, PICTURE_RGBA);
        const picture = {image, tint: PICTURE_TINT, width: PICTURE_WIDTH, height: PICTURE_HEIGHT};
        source.badges = new Map([["assets", {...FOLDER_BADGE, background: TextColor.DEFAULT, pictureOrNone: picture}]]);
        createView();
        expect(componentOf(entityManager, shownTreeRow(world, view, "assets"), UiText).leadingColumns).toBe(TREE_DISCLOSURE_COLUMNS + PICTURE_WIDTH + BADGE_THEME.badgeGap!);
        const list = drawList(), left = contentLeftOf("assets") + TREE_DISCLOSURE_COLUMNS, top = componentOf(entityManager, shownTreeRow(world, view, "assets"), UiRect).y;
        const images = placedOf(list, UI_DRAW_IMAGE, TextColor.DEFAULT);
        expect(images).toEqual([[left, top + (TEXT_ROW - PICTURE_HEIGHT) * HALF, PICTURE_WIDTH, PICTURE_HEIGHT]]);
        const command = list.kinds.indexOf(UI_DRAW_IMAGE);
        expect([list.images[command], list.tints[command]]).toEqual([image, PICTURE_TINT]);
        expect(placedOf(list, UI_DRAW_TEXT, FOLDER_BADGE.foreground).length).toBe(0);
        source.badges = new Map([["assets", {...FOLDER_BADGE, background: TextColor.DEFAULT, pictureOrNone: {...picture, tint: OTHER_BADGE_RGB}}]]);
        source.version++;
        settle();
        expect(drawList().tints[drawList().kinds.indexOf(UI_DRAW_IMAGE)]).toBe(OTHER_BADGE_RGB);
    });
});
