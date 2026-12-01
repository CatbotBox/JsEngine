import type {Entity} from "../../engine/core";
import type {EditorEvent, EditorMode, EditorNetworkStats, EditorViewInfo} from "../editorProtocol";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import type {SceneViewId} from "../project/dockPanelIds";
import type {MenuEntry} from "./commandMenus";
import type {CommandRegistry} from "./commandRegistry";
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

export interface SceneViewSlot {
    readonly view: SceneViewId;
    readonly viewport: HTMLElement;
}

export interface ClientViewSlot {
    readonly client: number;
    readonly viewport: HTMLElement;
}

export interface SceneViewSlotWatcher {
    opened(slot: SceneViewSlot, shown: boolean): void;

    shown(view: SceneViewId, shown: boolean): void;

    closed(view: SceneViewId): void;
}

export interface EditorShell {
    readonly viewport: HTMLElement;
    readonly commands: CommandRegistry;

    mount(session: EditorSession): Promise<void>;

    replaceSession(session: EditorSession, remap: EntityRemap): Promise<void>;

    notice(level: EditorNoticeLevel, text: string, stack?: string): void;

    showTargetLabel(text: string): void;

    setGameTargetMenu(entries: readonly MenuEntry[]): void;

    watchSceneViews(watcher: SceneViewSlotWatcher): () => void;

    openClientViews(count: number): readonly ClientViewSlot[];

    closeClientViews(): void;
}
