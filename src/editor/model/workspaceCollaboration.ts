import type {CollabMember, CollabMemberId, CollabRecordId} from "../project/collabProtocol";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {EditorWorkspace} from "./editorWorkspace";
import type {EditorRequester} from "./undoStack";

export interface WorkspaceCollaboration {
    readonly requester: EditorRequester;
    readonly members: readonly CollabMember[];
    readonly selfIdOrNone: CollabMemberId | undefined;

    selectorsOf(path: string, recordId: CollabRecordId): readonly CollabMember[];

    settle(): Promise<boolean>;

    sceneLoaded(path: string, version: ProjectFileVersion): void;

    sceneSaved(path: string): void;

    awaitSaveNotice(path: string, version: ProjectFileVersion): Promise<void>;

    documentsRestored(): Promise<void>;

    editingResumed(): void;

    sessionReplaced(): void;

    detach(): void;
}

export interface WorkspaceCollaborationFactory {
    attach(workspace: EditorWorkspace): WorkspaceCollaboration;
}
