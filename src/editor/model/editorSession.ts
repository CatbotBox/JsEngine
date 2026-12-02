import type {Entity} from "../../engine/core";
import type {EditorEvent, EditorMode, EditorNetworkStats, EditorViewInfo} from "../editorProtocol";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {EditorClient} from "./editorClient";
import type {StackMapper} from "./stackMapper";

export interface EditorProject {
    readonly name: string;
    readonly startScene: string | null;
}

export interface EditorEventSource {
    onEvent(listener: (event: EditorEvent) => void): () => void;
}

export interface SceneFrameSource {
    onFrameInfo(listener: (info: EditorViewInfo) => void): () => void;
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
}

export type EntityRemap = ReadonlyMap<Entity, Entity>;

export type EditorNoticeLevel = "info" | "warn" | "error";
