import type {NetworkRoomChatMessage} from "../../engine/network/room";
import type {CollabMember, CollabMemberId, CollabRecordId} from "../project/collabProtocol";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {EditorWorkspace} from "./editorWorkspace";
import type {EditorRequester, UndoGuard} from "./undoStack";

export interface CollabPosition {
    readonly room: number;
    readonly appliedSeqs: ReadonlyMap<string, number>;
    readonly nextOpId: number;
}

export interface WorkspaceCollaboration {
    readonly requester: EditorRequester;
    readonly members: readonly CollabMember[];
    readonly selfIdOrNone: CollabMemberId | undefined;
    readonly undoGuard: UndoGuard | undefined;
    readonly relaying: boolean;
    readonly sharesWithOthers: boolean;
    readonly settled: boolean;
    readonly position: CollabPosition;
    readonly chat: readonly NetworkRoomChatMessage[];
    readonly unreadChat: number;

    selectorsOf(path: string, recordId: CollabRecordId): readonly CollabMember[];

    sendChat(text: string): boolean;

    markChatRead(): void;

    settle(): Promise<boolean>;

    whenCaughtUp(): Promise<void>;

    sceneLoaded(path: string, version: ProjectFileVersion): void;

    sceneSaved(path: string): void;

    awaitSaveNotice(path: string, version: ProjectFileVersion): Promise<void>;

    documentsRestored(): Promise<void>;

    shareUnsavedScenes(paths: readonly string[]): Promise<void>;

    canReturnTo(position: CollabPosition): boolean;

    returnedTo(position: CollabPosition, paths: readonly string[]): Promise<void>;

    editingResumed(): void;

    sessionReplaced(): void;

    rename(name: string | null): void;

    detach(): void;
}

export interface WorkspaceCollaborationFactory {
    attach(workspace: EditorWorkspace): WorkspaceCollaboration;
}
