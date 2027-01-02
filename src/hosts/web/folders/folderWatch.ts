import type {FolderHandle} from "./folderHandles";

export interface FolderChangeRecord {
    readonly type: "appeared" | "disappeared" | "modified" | "moved" | "unknown" | "errored";
    readonly relativePathComponents: readonly string[];
    readonly relativePathMovedFrom?: readonly string[] | null;
}

export interface FolderObserver {
    observe(folder: FolderHandle, options: {readonly recursive: boolean}): Promise<void>;

    disconnect(): void;
}

export type FolderObserverClass = new (seen: (records: readonly FolderChangeRecord[]) => void) => FolderObserver;

export interface PageFocusNotices {
    onFocus(listener: () => void): () => void;
}

export interface FolderWatchSources {
    readonly observerOrNone: FolderObserverClass | undefined;
    readonly focus: PageFocusNotices;
}

export type FolderChanged = (pathsOrUndefinedIfUnknown: readonly string[] | undefined) => void;

const SEPARATOR = "/";
const ENTIRE_TREE = {recursive: true} as const;
const FOCUS_CHANNEL = "jsengine-page-focus";
const SHOWN = "visible";
const ANYTHING = undefined;
const NOT_WATCHING = (): void => undefined;

export class FolderWatch {
    private stopFocus = NOT_WATCHING;
    private observerOrNone: FolderObserver | undefined;
    private closed = false;

    private constructor(private readonly focus: PageFocusNotices, private readonly changed: FolderChanged) {
    }

    public static async start(folder: FolderHandle, {observerOrNone, focus}: FolderWatchSources, changed: FolderChanged): Promise<FolderWatch> {
        const watch = new FolderWatch(focus, changed);
        try {
            if (observerOrNone === undefined) throw new Error("this browser has no folder observer");
            const observer = new observerOrNone(records => watch.seen(records));
            await observer.observe(folder, ENTIRE_TREE);
            watch.observerOrNone = observer;
        } catch {
            watch.lookOnFocus();
        }
        return watch;
    }

    public get seesChanges(): boolean {
        return this.observerOrNone !== undefined;
    }

    public close(): void {
        this.closed = true;
        this.observerOrNone?.disconnect();
        this.observerOrNone = undefined;
        this.stopFocus();
        this.stopFocus = NOT_WATCHING;
    }

    private seen(records: readonly FolderChangeRecord[]): void {
        if (this.closed) return;
        if (records.some(({type}) => type === "errored")) {
            this.observerOrNone?.disconnect();
            this.observerOrNone = undefined;
            this.lookOnFocus();
            this.changed(ANYTHING);
            return;
        }
        const paths = records.flatMap(({relativePathComponents, relativePathMovedFrom}) => [relativePathComponents, relativePathMovedFrom ?? []]).filter(({length}) => length > 0).map(names => names.join(SEPARATOR));
        this.changed(records.some(({type, relativePathComponents}) => type === "unknown" || relativePathComponents.length === 0) ? ANYTHING : [...new Set(paths)]);
    }

    private lookOnFocus(): void {
        if (!this.closed) this.stopFocus = this.focus.onFocus(() => this.changed(ANYTHING));
    }
}

export function announcePageFocus(page: Window): () => void {
    const channel = new BroadcastChannel(FOCUS_CHANNEL), announce = (): void => channel.postMessage(null), shown = (): void => {
        if (page.document.visibilityState === SHOWN) announce();
    };
    page.addEventListener("focus", announce);
    page.document.addEventListener("visibilitychange", shown);
    return () => {
        page.removeEventListener("focus", announce);
        page.document.removeEventListener("visibilitychange", shown);
        channel.close();
    };
}

export function pageFocusNotices(): PageFocusNotices {
    return {
        onFocus: listener => {
            const channel = new BroadcastChannel(FOCUS_CHANNEL);
            channel.onmessage = listener;
            return () => channel.close();
        },
    };
}

export function browserFolderWatchSources(): FolderWatchSources {
    return {observerOrNone: (globalThis as {readonly FileSystemObserver?: FolderObserverClass}).FileSystemObserver, focus: pageFocusNotices()};
}
