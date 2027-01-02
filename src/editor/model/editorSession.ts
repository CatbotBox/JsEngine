import type {ReadOnlyTexts} from "./guestAccess";
import type {Entity} from "../../engine/core";
import type {EditorEvent, EditorFrameInfo, EditorMode, EditorNetworkStats} from "../editorProtocol";
import type {CollabRole} from "../project/collabProtocol";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {EditorClient} from "./editorClient";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";

interface EditorProject {
    readonly name: string;
    readonly startScene: string | null;
    readonly storageKey?: string;
}

export interface EditorEventSource {
    onEvent(listener: (event: EditorEvent) => void): () => void;
}

export interface SceneFrameSource {
    onFrameInfo(listener: (info: EditorFrameInfo) => void): () => void;
}

export type EditorPlaySessionRole = "server" | "client";

export interface EditorPlaySession {
    readonly label: string;
    readonly role: EditorPlaySessionRole;

    networkStats(): Promise<EditorNetworkStats | null>;
}

export interface EditorPlaySessions {
    readonly sessions: readonly EditorPlaySession[];

    onChange(listener: () => void): () => void;

    leavingPlay(): Promise<void>;

    modeApplied(mode: EditorMode): Promise<void>;

    stepped(): Promise<void>;
}

export interface EditorSession {
    readonly client: EditorClient;
    readonly events: EditorEventSource;
    readonly files: ProjectFileSystem;
    readonly project: EditorProject;
    readonly sceneFrames?: SceneFrameSource;
    readonly playSessions?: EditorPlaySessions;
    readonly collaboration?: WorkspaceCollaborationFactory;
    readonly role?: CollabRole;
    readonly readOnlyTexts?: ReadOnlyTexts;
}

export interface EditorSessionWorld {
    readonly client: EditorClient;
    readonly events: EditorEventSource;
}

export interface EditorSessionProject {
    readonly files: ProjectFileSystem;
    readonly project: EditorProject;
}

export type EditorSessionExtras = Pick<EditorSession, "sceneFrames" | "playSessions" | "collaboration" | "role" | "readOnlyTexts">;

const NO_SESSION_EXTRAS: EditorSessionExtras = {};

export function editorSessionOf(world: EditorSessionWorld, project: EditorSessionProject, extras: EditorSessionExtras = NO_SESSION_EXTRAS): EditorSession {
    return {client: world.client, events: world.events, files: project.files, project: project.project, ...extras};
}

export type EntityRemap = ReadonlyMap<Entity, Entity>;

export type EditorNoticeLevel = "info" | "warn" | "error";
