import type {Entity} from "../../engine/core";
import type {EditorEvent, EditorFrameInfo, EditorMode, EditorNetworkStats} from "../editorProtocol";
import type {CollabRole} from "../project/collabProtocol";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {EditorClient} from "./editorClient";
import type {StackMapper} from "./stackMapper";
import type {WorkspaceCollaborationFactory} from "./workspaceCollaboration";

export interface EditorProject {
    readonly name: string;
    readonly startScene: string | null;
}

export interface EditorEventSource {
    onEvent(listener: (event: EditorEvent) => void): () => void;
}

export interface SceneFrameSource {
    onFrameInfo(listener: (info: EditorFrameInfo) => void): () => void;
}

export interface EditorSessionAudio {
    unlock(): void;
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
    readonly stackMapper?: StackMapper;
    readonly sceneFrames?: SceneFrameSource;
    readonly audio?: EditorSessionAudio;
    readonly playSessions?: EditorPlaySessions;
    readonly collaboration?: WorkspaceCollaborationFactory;
    readonly role?: CollabRole;
}

export interface EditorSessionWorld {
    readonly client: EditorClient;
    readonly events: EditorEventSource;
}

export interface EditorSessionProject {
    readonly files: ProjectFileSystem;
    readonly project: EditorProject;
    readonly stackMapper?: StackMapper;
}

export type EditorSessionExtras = Pick<EditorSession, "sceneFrames" | "audio" | "playSessions" | "collaboration" | "role">;

const NO_SESSION_EXTRAS: EditorSessionExtras = {};

export function editorSessionOf(world: EditorSessionWorld, project: EditorSessionProject, extras: EditorSessionExtras = NO_SESSION_EXTRAS): EditorSession {
    return {client: world.client, events: world.events, files: project.files, project: project.project, stackMapper: project.stackMapper, ...extras};
}

export type EntityRemap = ReadonlyMap<Entity, Entity>;

export type EditorNoticeLevel = "info" | "warn" | "error";
