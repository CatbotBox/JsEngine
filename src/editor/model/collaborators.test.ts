import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary} from "../editorProtocol";
import {Color} from "../../engine/rendering/color";
import type {CollabMember} from "../project/collabProtocol";
import {collaboratorLines, selectorsOfSummary} from "./collaborators";
import type {CollaboratorWorkspace} from "./collaborators";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

const LEVEL_PATH = "scenes/level.scene.json";
const LEVEL_SCENE_ID = 4;
const UNTITLED_SCENE_ID = 5;
const DOOR_RECORD = 2;
const ANA: CollabMember = {id: 1, name: "Ana", color: Color.hex("#0090ff"), role: "editor", presence: {activeScene: LEVEL_PATH, selection: [], unsavedFiles: []}};
const BEN: CollabMember = {id: 2, name: "ben", color: Color.hex("#f76b15"), role: "editor", presence: {activeScene: null, selection: [{path: LEVEL_PATH, recordId: DOOR_RECORD}, {path: LEVEL_PATH, recordId: 3}], unsavedFiles: []}};

function collaboration(members: readonly CollabMember[], selfId: number): WorkspaceCollaboration {
    return {
        members,
        selfIdOrNone: selfId,
        selectorsOf: (path, recordId) => members.filter(member => member.id !== selfId && member.presence.selection.some(ref => ref.path === path && ref.recordId === recordId)),
    } as Partial<WorkspaceCollaboration> as WorkspaceCollaboration;
}

function workspaceWith(collaborationOrNone: WorkspaceCollaboration | undefined): CollaboratorWorkspace {
    return {
        collaboration: collaborationOrNone,
        scenes: {worldScenes: {scenes: [{id: LEVEL_SCENE_ID, path: LEVEL_PATH}, {id: UNTITLED_SCENE_ID, path: null}], activeSceneId: LEVEL_SCENE_ID}},
    } as unknown as CollaboratorWorkspace;
}

function summary(recordId: number | null, sceneId: number): EditorEntitySummary {
    return {entity: 7 as Entity, recordId, name: "Door", enabled: true, parent: null, siblingIndex: 0, prefabSourcePath: null, componentTypeNames: [], sceneId};
}

describe("collaborator presentation", () => {
    test("lines name each member, mark this editor and say where they are", () => {
        expect(collaboratorLines(undefined)).toEqual([]);
        expect(collaboratorLines(collaboration([ANA, BEN], ANA.id)).map(line => [line.text, line.self])).toEqual([
            ["Ana (you)  level", true],
            ["ben  no scene open, 2 selected", false],
        ]);
    });

    test("an entity shows the other members whose selection holds its scene path and record id", () => {
        const workspace = workspaceWith(collaboration([ANA, BEN], ANA.id));
        expect(selectorsOfSummary(workspace, summary(DOOR_RECORD, LEVEL_SCENE_ID)).map(member => member.name)).toEqual(["ben"]);
        expect(selectorsOfSummary(workspace, summary(DOOR_RECORD, UNTITLED_SCENE_ID))).toEqual([]);
        expect(selectorsOfSummary(workspace, summary(null, LEVEL_SCENE_ID))).toEqual([]);
        expect(selectorsOfSummary(workspaceWith(undefined), summary(DOOR_RECORD, LEVEL_SCENE_ID))).toEqual([]);
    });
});
