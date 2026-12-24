import type {EditorEntitySummary} from "../editorProtocol";
import {CollabRole} from "../project/collabProtocol";
import type {CollabMember, CollabRgb} from "../project/collabProtocol";
import type {EditorWorkspace} from "./editorWorkspace";
import {GUEST_BADGE_TEXT} from "./guestAccess";
import {stemOf} from "./projectFiles";
import type {WorkspaceCollaboration} from "./workspaceCollaboration";

export interface CollaboratorLine {
    readonly memberId: number;
    readonly text: string;
    readonly color: CollabRgb;
    readonly self: boolean;
    readonly badgeOrNone: string | undefined;
}

export type CollaboratorWorkspace = Pick<EditorWorkspace, "collaboration" | "scenes">;

export const COLLABORATORS_HEADING = "In the session";

const NO_SELECTORS: readonly CollabMember[] = [];
const NO_LINES: readonly CollaboratorLine[] = [];
const SELF_SUFFIX = " (you)";
const NO_SCENE_TEXT = "no scene open";
const SEPARATOR = "  ";
const UNKNOWN_INITIAL = "?";

export function collaboratorLines(collaborationOrNone: WorkspaceCollaboration | undefined): readonly CollaboratorLine[] {
    if (collaborationOrNone === undefined || collaborationOrNone.members.length === 0) return NO_LINES;
    const selfId = collaborationOrNone.selfIdOrNone;
    return collaborationOrNone.members.map(member => {
        const self = member.id === selfId;
        const where = member.presence.activeScene === null ? NO_SCENE_TEXT : stemOf(member.presence.activeScene);
        const selected = member.presence.selection.length === 0 ? "" : `, ${member.presence.selection.length} selected`;
        const badgeOrNone = member.role === CollabRole.Guest ? GUEST_BADGE_TEXT : undefined;
        return {memberId: member.id, text: `${member.name}${self ? SELF_SUFFIX : ""}${SEPARATOR}${where}${selected}`, color: member.color, self, badgeOrNone};
    });
}

export function badgedCollaboratorText(line: CollaboratorLine): string {
    return line.badgeOrNone === undefined ? line.text : `${line.text}${SEPARATOR}[${line.badgeOrNone}]`;
}

export function selectorsOfSummary(workspace: CollaboratorWorkspace, summary: EditorEntitySummary): readonly CollabMember[] {
    const collaboration = workspace.collaboration;
    if (collaboration === undefined || summary.recordId === null) return NO_SELECTORS;
    const path = workspace.scenes.worldScenes.scenes.find(scene => scene.id === summary.sceneId)?.path ?? null;
    return path === null ? NO_SELECTORS : collaboration.selectorsOf(path, summary.recordId);
}

export function memberInitial(name: string): string {
    const first = name.trim().charAt(0).toUpperCase();
    return first.length === 0 ? UNKNOWN_INITIAL : first;
}
