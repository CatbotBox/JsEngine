import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntityBounds, EditorVec3} from "../editorProtocol";
import {Color} from "../../engine/rendering/color";
import type {CollabMember} from "../project/collabProtocol";
import {FAKE_SCREEN_HEIGHT, FAKE_SCREEN_WIDTH, FakeSceneWorld} from "./fakeSceneWorld";
import {othersSelectionNamesOf} from "./othersSelectionNames";
import type {SelectionName} from "./othersSelectionNames";
import type {OthersSelection} from "./othersSelections";
import {SCENE_OVERLAY_UNITS_PER_ROW} from "./sceneViewArea";
import type {SceneOverlayState} from "./sceneViewController";

const DOOR = 1 as Entity;
const LAMP = 2 as Entity;
const UNSCALED = 1;
const DOUBLED = 2;
const BEN_COLOR = Color.hex("#f76b15");
const CLEO_COLOR = Color.hex("#30a46c");
const BEN = member(2, "Ben", BEN_COLOR);
const CLEO = member(3, "Cleo", CLEO_COLOR);
const BEHIND_THE_CAMERA = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1];

function member(id: number, name: string, color: Color): CollabMember {
    return {id, name, color, role: "editor", presence: {activeScene: null, selection: [], unsavedFiles: []}};
}

function box(entity: Entity, min: EditorVec3, max: EditorVec3): EditorEntityBounds {
    return {entity, min, max, pivot: min, rotation: [0, 0, 0, 1]};
}

function overlayWith(...bounds: readonly EditorEntityBounds[]): SceneOverlayState {
    const scale = {originLeftPx: 0, originTopPx: 0, pxPerUnitX: 1, pxPerUnitY: SCENE_OVERLAY_UNITS_PER_ROW};
    return {info: {...new FakeSceneWorld().viewInfo(), bounds}, scale, handles: [], highlighted: undefined};
}

function placesOf(names: readonly SelectionName[]): (readonly [string, number, number])[] {
    return names.map(({text, x, y}) => [text, x, y]);
}

const DOOR_BOX = box(DOOR, [0, 0, 0], [4, 4, 0]);
const LAMP_BOX = box(LAMP, [10, 0, 0], [12, 2, 0]);
const BEN_ON_DOOR: OthersSelection = {entity: DOOR, members: [BEN]};

describe("the names beside the others' selections", () => {
    test("a name stands in its owner's colour on the row above the outline's left edge, also in a scaled interface", () => {
        const names = othersSelectionNamesOf(overlayWith(DOOR_BOX), [BEN_ON_DOOR], UNSCALED);
        expect(names).toEqual([{text: "Ben", color: BEN_COLOR, x: 10, y: 2}]);
        expect(placesOf(othersSelectionNamesOf(overlayWith(DOOR_BOX), [BEN_ON_DOOR], DOUBLED))).toEqual([["Ben", 5, 0.5]]);
    });

    test("people on one entity share a line in the first one's colour, and nobody is named twice", () => {
        const others: readonly OthersSelection[] = [{entity: DOOR, members: [BEN]}, {entity: LAMP, members: [BEN, CLEO]}];
        expect(othersSelectionNamesOf(overlayWith(DOOR_BOX, LAMP_BOX), others, UNSCALED).map(({text, color}) => [text, color])).toEqual([["Ben", BEN_COLOR], ["Cleo", CLEO_COLOR]]);
        const together: readonly OthersSelection[] = [{entity: DOOR, members: [BEN, CLEO]}, {entity: LAMP, members: [BEN]}];
        expect(othersSelectionNamesOf(overlayWith(DOOR_BOX, LAMP_BOX), together, UNSCALED).map(({text, color}) => [text, color])).toEqual([["Ben, Cleo", BEN_COLOR]]);
    });

    test("an entity without a size is named at its marker", () => {
        expect(placesOf(othersSelectionNamesOf(overlayWith(box(DOOR, [0, 0, 0], [0, 0, 0])), [BEN_ON_DOOR], UNSCALED))).toEqual([["Ben", 9, 3.5]]);
    });

    test("a name stays inside the view when the outline reaches over its edge", () => {
        const topLeft = box(DOOR, [-20, 0, 0], [0, 40, 0]), right = box(DOOR, [28, 0, 0], [60, 4, 0]);
        expect(placesOf(othersSelectionNamesOf(overlayWith(topLeft), [BEN_ON_DOOR], UNSCALED))).toEqual([["Ben", 0, 0]]);
        expect(placesOf(othersSelectionNamesOf(overlayWith(right), [BEN_ON_DOOR], UNSCALED))).toEqual([["Ben", FAKE_SCREEN_WIDTH - " Ben ".length, 2]]);
    });

    test("somebody whose first entity is out of sight is named at the next one, and at none if all are", () => {
        const outOfSight = [box(DOOR, [40, 0, 0], [44, 4, 0]), box(DOOR, [-20, 0, 0], [-12, 4, 0]), box(DOOR, [0, 40, 0], [4, 44, 0]), box(DOOR, [0, -60, 0], [4, -40, 0])];
        const both: readonly OthersSelection[] = [BEN_ON_DOOR, {entity: LAMP, members: [BEN]}];
        for (const hidden of outOfSight) {
            expect(placesOf(othersSelectionNamesOf(overlayWith(hidden, LAMP_BOX), both, UNSCALED))).toEqual([["Ben", 20, 3]]);
            expect(othersSelectionNamesOf(overlayWith(hidden), [BEN_ON_DOOR], UNSCALED)).toEqual([]);
        }
    });

    test("there are no names without a view, without bounds, or behind the camera", () => {
        const overlay = overlayWith(DOOR_BOX, box(LAMP, [0, 0, 0], [0, 0, 0]));
        expect(othersSelectionNamesOf(undefined, [BEN_ON_DOOR], UNSCALED)).toEqual([]);
        expect(othersSelectionNamesOf(overlayWith(LAMP_BOX), [BEN_ON_DOOR], UNSCALED)).toEqual([]);
        const behind: SceneOverlayState = {...overlay, info: {...overlay.info, worldToScreen: BEHIND_THE_CAMERA}};
        expect(othersSelectionNamesOf(behind, [BEN_ON_DOOR, {entity: LAMP, members: [CLEO]}], UNSCALED)).toEqual([]);
    });
});
