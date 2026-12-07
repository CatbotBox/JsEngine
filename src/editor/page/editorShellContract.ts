import type {SceneViewId} from "../project/dockPanelIds";
import type {MenuEntry} from "../model/commandMenuEntries";
import type {CommandRegistry} from "../model/commandRegistry";
import type {EditorNoticeLevel, EditorSession, EntityRemap} from "../model/editorSession";

export interface SceneViewSlot {
    readonly view: SceneViewId;
    readonly viewport: HTMLElement;
}

export interface UiViewSlot {
    readonly viewport: HTMLElement;
}

export interface UiViewSlotWatcher {
    opened(slot: UiViewSlot, shown: boolean): void;

    shown(shown: boolean): void;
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

export interface GameViewWatcher {
    shown(shown: boolean): void;
}

export interface EditorShell {
    readonly viewport: HTMLElement;
    readonly commands: CommandRegistry;

    mount(session: EditorSession): Promise<void>;

    replaceSession(session: EditorSession, remap: EntityRemap): Promise<void>;

    notice(level: EditorNoticeLevel, text: string, stack?: string): void;

    showTypeDiagnostics(lines: readonly string[]): void;

    showTargetLabel(text: string): void;

    setGameTargetMenu(entries: readonly MenuEntry[]): void;

    watchSceneViews(watcher: SceneViewSlotWatcher): () => void;

    watchGameView(watcher: GameViewWatcher): () => void;

    watchUiView(watcher: UiViewSlotWatcher): () => void;

    openClientViews(count: number): readonly ClientViewSlot[];

    closeClientViews(): void;
}
