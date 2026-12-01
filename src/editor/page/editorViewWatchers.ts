import type {SceneViewId} from "../project/dockPanelIds";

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

export interface GameViewWatcher {
    shown(shown: boolean): void;
}
