import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorEntitySummary} from "../editorProtocol";
import type {CollabMember} from "../project/collabProtocol";
import {badgedCollaboratorText, collaboratorLines, cssColorOf, memberInitial, selectedByText, selectorsOfSummary} from "./collaborators";
import type {CollaboratorWorkspace} from "./collaborators";
import {GUEST_BADGE_TEXT} from "./guestAccess";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

const LEVEL_PATH = "scenes/level.scene.json";
const LEVEL_SCENE_ID = 4;
const UNTITLED_SCENE_ID = 5;
const DOOR_RECORD = 2;
const ANA: CollabMember = {id: 1, name: "Ana", color: 0x0090FF, role: "editor", activeScene: LEVEL_PATH, selection: []};
const BEN: CollabMember = {id: 2, name: "ben", color: 0xF76B15, role: "editor", activeScene: null, selection: [{path: LEVEL_PATH, recordId: DOOR_RECORD}, {path: LEVEL_PATH, recordId: 3}]};
const GUS: CollabMember = {id: 3, name: "Gus", color: 0x30A46C, role: "guest", activeScene: LEVEL_PATH, selection: []};

function collaboration(members: readonly CollabMember[], selfId: number): WorkspaceCollaboration {
    return {
        members,
        selfIdOrNone: selfId,
        selectorsOf: (path, recordId) => members.filter(member => member.id !== selfId && member.selection.some(ref => ref.path === path && ref.recordId === recordId)),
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

    test("read-only guests carry a Guest badge, shown as text where a line has no room for one", () => {
        const lines = collaboratorLines(collaboration([ANA, GUS], GUS.id));
        expect(lines.map(line => line.badgeOrNone)).toEqual([undefined, GUEST_BADGE_TEXT]);
        expect(lines.map(badgedCollaboratorText)).toEqual(["Ana  level", "Gus (you)  level  [Guest]"]);
    });

    test("an entity shows the other members whose selection holds its scene path and record id", () => {
        const workspace = workspaceWith(collaboration([ANA, BEN], ANA.id));
        expect(selectorsOfSummary(workspace, summary(DOOR_RECORD, LEVEL_SCENE_ID)).map(member => member.name)).toEqual(["ben"]);
        expect(selectorsOfSummary(workspace, summary(DOOR_RECORD, UNTITLED_SCENE_ID))).toEqual([]);
        expect(selectorsOfSummary(workspace, summary(null, LEVEL_SCENE_ID))).toEqual([]);
        expect(selectorsOfSummary(workspaceWith(undefined), summary(DOOR_RECORD, LEVEL_SCENE_ID))).toEqual([]);
    });

    test("markers read as initials over the member's colour", () => {
        expect([memberInitial("ben"), memberInitial("  "), cssColorOf(0x0090FF), selectedByText([ANA, BEN])]).toEqual(["B", "?", "#0090ff", "Selected by Ana, ben"]);
    });
});
