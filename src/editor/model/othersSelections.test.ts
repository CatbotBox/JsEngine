import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary} from "../editorProtocol";
import {Color} from "../../engine/rendering/color";
import type {CollabMember, CollabRecordRef} from "../project/collabProtocol";
import type {EditorStorage} from "./editorStorage";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {MAX_OTHERS_BOUNDS, OTHERS_SELECTIONS_STORAGE_KEY, OthersSelections, othersSelectionsOf} from "./othersSelections";
import type {OthersSelectionsWorkspace} from "./othersSelections";

const LEVEL_PATH = "scenes/level.scene.json";
const CAVE_PATH = "scenes/cave.scene.json";
const LEVEL_SCENE_ID = 4;
const UNTITLED_SCENE_ID = 5;
const DOOR_RECORD = 2;
const LAMP_RECORD = 3;
const DOOR = 70 as Entity;
const LAMP = 71 as Entity;
const UNTITLED_DOOR = 72 as Entity;
const DOOR_IN_NEW_WORLD = 170 as Entity;
const SELF_ID = 1;
const BEN_ID = 2;
const CLEO_ID = 3;
const DOOR_REF: CollabRecordRef = {path: LEVEL_PATH, recordId: DOOR_RECORD};
const LAMP_REF: CollabRecordRef = {path: LEVEL_PATH, recordId: LAMP_RECORD};

function member(id: number, name: string, selection: readonly CollabRecordRef[]): CollabMember {
    return {id, name, color: Color.hex("#f76b15"), role: "editor", presence: {activeScene: LEVEL_PATH, selection, unsavedFiles: []}};
}

function summary(entity: Entity, recordId: number | null, sceneId: number): EditorEntitySummary {
    return {entity, recordId, name: "Door", enabled: true, parent: null, siblingIndex: 0, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

const LEVEL_ENTITIES = [summary(DOOR, DOOR_RECORD, LEVEL_SCENE_ID), summary(LAMP, LAMP_RECORD, LEVEL_SCENE_ID), summary(UNTITLED_DOOR, DOOR_RECORD, UNTITLED_SCENE_ID)];

class FakeWorkspace {
    public collaboration: {members: readonly CollabMember[]; readonly selfIdOrNone: number} | undefined;
    public entities: readonly EditorEntitySummary[] = LEVEL_ENTITIES;
    public readonly scenes = {worldScenes: {scenes: [{id: LEVEL_SCENE_ID, path: LEVEL_PATH}, {id: UNTITLED_SCENE_ID, path: null}], activeSceneId: LEVEL_SCENE_ID}};

    public constructor(...members: readonly CollabMember[]) {
        this.collaboration = {members, selfIdOrNone: SELF_ID};
    }

    public get asWorkspace(): OthersSelectionsWorkspace {
        return this as unknown as OthersSelectionsWorkspace;
    }
}

function selectionsIn(workspace: FakeWorkspace, storage: EditorStorage = new MemoryEditorStorage()) {
    const sent: (readonly Entity[])[] = [];
    const selections = new OthersSelections({workspace: workspace.asWorkspace, storage, send: async entities => void sent.push(entities)});
    return {selections, sent};
}

function sending(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve));
}

function namesByEntity(workspace: FakeWorkspace): (readonly [Entity, string])[] {
    return othersSelectionsOf(workspace.asWorkspace).map(({entity, members}) => [entity, members.map(({name}) => name).join()]);
}

describe("what the others in the session have selected", () => {
    test("each entity comes once with everybody who selected it, without this editor's own selection", () => {
        const workspace = new FakeWorkspace(member(SELF_ID, "Ana", [LAMP_REF]), member(BEN_ID, "Ben", [DOOR_REF, DOOR_REF, LAMP_REF]), member(CLEO_ID, "Cleo", [DOOR_REF]));
        expect(namesByEntity(workspace)).toEqual([[DOOR, "Ben,Cleo"], [LAMP, "Ben"]]);
    });

    test("entities of scenes that aren't open here, that this world doesn't have or that were never saved are left out", () => {
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", [{path: CAVE_PATH, recordId: DOOR_RECORD}, {path: LEVEL_PATH, recordId: 99}]));
        expect(namesByEntity(workspace)).toEqual([]);
        workspace.collaboration = undefined;
        expect(namesByEntity(workspace)).toEqual([]);
    });

    test("a large selection is cut", () => {
        const records = Array.from({length: MAX_OTHERS_BOUNDS + 1}, (_, index) => index + 1);
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", records.map(recordId => ({path: LEVEL_PATH, recordId}))));
        workspace.entities = records.map(recordId => summary(recordId as Entity, recordId, LEVEL_SCENE_ID));
        expect(othersSelectionsOf(workspace.asWorkspace).length).toBe(MAX_OTHERS_BOUNDS);
    });
});

describe("the world's list of the others' selections", () => {
    test("is sent only when the entities change", async () => {
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", [DOOR_REF]));
        const {selections, sent} = selectionsIn(workspace);
        selections.refresh();
        await sending();
        selections.refresh();
        await sending();
        expect([sent, selections.entities]).toEqual([[[DOOR]], [DOOR]]);
        workspace.collaboration = undefined;
        selections.refresh();
        await sending();
        expect([sent.at(-1), selections.all]).toEqual([[], []]);
    });

    test("never reaches a new world with entities of the old one, only once the new one listed its own", async () => {
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", [DOOR_REF]));
        const {selections, sent} = selectionsIn(workspace);
        selections.refresh();
        await sending();
        selections.worldReplaced();
        workspace.collaboration!.members = [member(BEN_ID, "Ben", [DOOR_REF, LAMP_REF])];
        selections.refresh();
        await sending();
        expect([sent, selections.all]).toEqual([[[DOOR]], []]);
        workspace.entities = [summary(DOOR_IN_NEW_WORLD, DOOR_RECORD, LEVEL_SCENE_ID)];
        selections.entitiesListed();
        await sending();
        expect(sent).toEqual([[DOOR], [DOOR_IN_NEW_WORLD]]);
    });

    test("a rename of somebody shows at once although the entities stay the same", () => {
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", [DOOR_REF]));
        const {selections} = selectionsIn(workspace);
        selections.refresh();
        workspace.collaboration!.members = [member(BEN_ID, "Benno", [DOOR_REF])];
        selections.refresh();
        expect(selections.all.map(({members}) => members.map(({name}) => name))).toEqual([["Benno"]]);
    });

    test("turned off nothing is shown or sent, also the next time the editor opens, until it is turned on again", async () => {
        const workspace = new FakeWorkspace(member(BEN_ID, "Ben", [DOOR_REF])), storage = new MemoryEditorStorage();
        const {selections, sent} = selectionsIn(workspace, storage);
        selections.refresh();
        await sending();
        selections.setShown(false);
        await sending();
        expect([selections.shown, selections.all, sent]).toEqual([false, [], [[DOOR], []]]);
        expect([...storage.values.keys()]).toEqual([OTHERS_SELECTIONS_STORAGE_KEY]);
        const reopened = selectionsIn(workspace, storage);
        reopened.selections.refresh();
        expect([reopened.selections.shown, reopened.selections.all, reopened.sent]).toEqual([false, [], []]);
        reopened.selections.setShown(true);
        await sending();
        expect([reopened.selections.shown, reopened.sent, selectionsIn(workspace, storage).selections.shown]).toEqual([true, [[DOOR]], true]);
    });
});
