import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, fixedSize} from "../../testing/uiTestRig";
import {MapTreeSource, PLANET_ROOTS, shownTreeRow} from "./treeTestRig";
import type {Entity, EntityManager, World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiText} from "../node/uiText";
import {UiList} from "./uiList";
import {UI_LIST_SYSTEMS} from "./uiListLookSystem";
import {selectListRow} from "./uiListSelecting";
import {treeRowIndexOf} from "./uiTreeNodes";
import {UiTreeSources} from "./uiTreeSources";
import {UiTreeView} from "./uiTreeView";
import type {UiTreeKey} from "./uiTreeView";
import {UI_TREE_VIEW_SYSTEMS} from "./uiTreeRenameSystem";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const VIEW_WIDTH = 30;
const VIEW_ROWS = 6;
const SETTLE_STEPS = 5;
const ROW_TEXT = TextColor.packedRgb(0xc0c0c0);
const SELECTED_TEXT = TextColor.packedRgb(0xffffff);
const COMET_TEXT = TextColor.packedRgb(0x6cb6ff);

class ColoredTreeSource extends MapTreeSource {
    public colors = new Map<UiTreeKey, TextColor>([["comet", COMET_TEXT]]);

    public foregroundOf(_view: Entity, key: UiTreeKey): TextColor {
        return this.colors.get(key) ?? TextColor.DEFAULT;
    }
}

describe("a tree source's own row colours", () => {
    let world: World;
    let entityManager: EntityManager;
    let view: Entity;
    let source: ColoredTreeSource;

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    function shownColors(): TextColor[] {
        return PLANET_ROOTS.map(key => componentOf(entityManager, shownTreeRow(world, view, key), UiText).foreground);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        source = new ColoredTreeSource(() => view);
        world.resources.getOrCreate(UiTreeSources).add(source);
        const list = Object.assign(new UiList(), {rowForeground: ROW_TEXT, selectedRowForeground: SELECTED_TEXT});
        view = entityManager.createEntity("planets", [new UiTreeView(), list, fixedSize(VIEW_WIDTH, VIEW_ROWS)]);
        settle();
    });

    test("a row with its own colour takes it, the others keep the list's", () => {
        expect(shownColors()).toEqual([ROW_TEXT, COMET_TEXT]);
    });

    test("the source's next version changes and clears the colours", () => {
        source.colors = new Map([["sun", COMET_TEXT]]);
        source.version++;
        settle();
        expect(shownColors()).toEqual([COMET_TEXT, ROW_TEXT]);
    });

    test("a selected row takes the list's colour for selected rows", () => {
        selectListRow(world, view, treeRowIndexOf(world, view, "comet"));
        settle();
        expect(shownColors()).toEqual([ROW_TEXT, SELECTED_TEXT]);
    });
});
