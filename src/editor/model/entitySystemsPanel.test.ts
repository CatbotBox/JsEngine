import type {Entity} from "../../engine/core";
import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorEntityDetails, EditorEntitySystem} from "../editorProtocol";
import {EMPTY_SELECTION_DETAILS} from "./editorRefresh";
import type {SelectionDetails} from "./editorRefresh";
import {
    ENTITY_SYSTEMS_LOADING_TEXT, entitySystemsHeading, entitySystemsPlaceholderText, entitySystemsShownOf, groupPathText, NO_MATCHING_SYSTEMS_TEXT, SELECT_ONE_ENTITY_TEXT,
} from "./entitySystemsPanel";
import type {EntitySystemsSource} from "./entitySystemsPanel";
import {systemStateText} from "./systemTree";

const RUNNING: EditorEntitySystem = {
    name: "MoveSystem",
    groupPath: ["TranslationSystemGroup", "InnerGroup"],
    enabled: true,
    running: true,
    suspendedWhileEditing: false,
    accessRecorded: true,
    components: [],
};
const PLAYER = 7 as Entity;
const OTHER = 8 as Entity;

function detailsOf(entity: Entity): EditorEntityDetails {
    return {entity} as EditorEntityDetails;
}

function sourceOf(selection: readonly Entity[], selectionDetails: SelectionDetails): EntitySystemsSource {
    return {selection, selectionDetails, summaryOf: entity => entity === PLAYER ? {name: "Player"} : undefined};
}

describe("entity systems panel", () => {
    test("names the state a system is in, disabled first", () => {
        expect(systemStateText(RUNNING)).toBe("running");
        expect(systemStateText({...RUNNING, running: false})).toBe("idle");
        expect(systemStateText({...RUNNING, running: false, suspendedWhileEditing: true})).toBe("paused while editing");
        expect(systemStateText({...RUNNING, enabled: false, suspendedWhileEditing: true})).toBe("disabled");
    });

    test("the heading counts the matching systems and names the entity", () => {
        expect(entitySystemsHeading(1, "Player")).toBe("1 system matches Player");
        expect(entitySystemsHeading(2, "Player")).toBe("2 systems match Player");
    });

    test("joins the group path", () => {
        expect(groupPathText(RUNNING)).toBe("TranslationSystemGroup › InnerGroup");
        expect(groupPathText({...RUNNING, groupPath: []})).toBe("");
    });

    test("asks for one entity, loads until that entity's systems arrive, then shows them under a heading", () => {
        const none = entitySystemsShownOf(sourceOf([], EMPTY_SELECTION_DETAILS));
        expect([none.kind, entitySystemsPlaceholderText(none)]).toEqual(["selectOne", SELECT_ONE_ENTITY_TEXT]);
        expect(entitySystemsShownOf(sourceOf([PLAYER, OTHER], EMPTY_SELECTION_DETAILS)).kind).toBe("selectOne");
        const stale = entitySystemsShownOf(sourceOf([PLAYER], {...EMPTY_SELECTION_DETAILS, details: [detailsOf(OTHER)], systems: {systems: [RUNNING]}}));
        expect([stale.kind, entitySystemsPlaceholderText(stale)]).toEqual(["loading", ENTITY_SYSTEMS_LOADING_TEXT]);
        expect(entitySystemsShownOf(sourceOf([PLAYER], {...EMPTY_SELECTION_DETAILS, details: [detailsOf(PLAYER)], systems: undefined})).kind).toBe("loading");
        const shown = entitySystemsShownOf(sourceOf([PLAYER], {...EMPTY_SELECTION_DETAILS, details: [detailsOf(PLAYER)], systems: {systems: [RUNNING]}}));
        expect(shown).toEqual({kind: "shown", entity: PLAYER, systems: [RUNNING], heading: "1 system matches Player"});
        expect(entitySystemsPlaceholderText(shown)).toBeUndefined();
        const empty = entitySystemsShownOf(sourceOf([OTHER], {...EMPTY_SELECTION_DETAILS, details: [detailsOf(OTHER)], systems: {systems: []}}));
        expect([entitySystemsPlaceholderText(empty), empty.kind === "shown" ? empty.heading : ""]).toEqual([NO_MATCHING_SYSTEMS_TEXT, `0 systems match Entity ${OTHER}`]);
    });
});
