import {mkdtempSync, rmSync, watch, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {errorText} from "../../engine/debugging/errorText";
import {FolderContents} from "./folderContents";
import type {FolderPredicate, WatchDepth} from "./folderContents";

export interface FolderWatcher {
    close(): void;
}

export interface FolderWatchOptions {
    readonly depth: WatchDepth;
    readonly skipsFolder?: FolderPredicate;
    readonly changed: (pathOrNoneIfUnknown: string | undefined) => void;
    readonly failed: (error: unknown) => void;
}

export type SystemFolderWatch = (folder: string, options: FolderWatchOptions) => FolderWatcher;

export interface FolderWatchingOptions {
    readonly systemWatch: SystemFolderWatch;
    readonly restartsLoseChanges: boolean;
}

interface WatchedFolder {
    readonly contents: FolderContents;
    readonly options: FolderWatchOptions;
    open: boolean;
}

interface StreamProbe {
    readonly folder: string;
    watcher: FolderWatcher | undefined;
    pulseTimer: ReturnType<typeof setTimeout> | undefined;
}

const PROBE_FOLDER_PREFIX = "jsengine-watch-probe-";
const PROBE_FILE = "pulse";
const FIRST_PULSE_INTERVAL_MS = 50;
const LONGEST_PULSE_INTERVAL_MS = 1_000;
const PULSE_INTERVAL_GROWTH = 2;
const PROBE_LIMIT_MS = 30_000;
const REMOVE_TREE = {recursive: true, force: true} as const;
const NO_FOLDER_SKIPPED: FolderPredicate = () => false;
const PLATFORM_WITH_ONE_EVENT_STREAM = "darwin";

function slashed(path: string): string {
    return path.replace(/\\/g, "/");
}

const watchWithSystem: SystemFolderWatch = (folder, {depth, changed, failed}) => {
    const watcher = watch(folder, {recursive: depth === "tree"}, (_event, name) => changed(name === null ? undefined : slashed(String(name))));
    watcher.on("error", failed);
    return watcher;
};

export class FolderWatching {
    private readonly watched = new Set<WatchedFolder>();
    private probe: StreamProbe | undefined;
    private probeScheduled = false;

    public constructor(private readonly options: FolderWatchingOptions) {
    }

    public watch(folder: string, options: FolderWatchOptions): FolderWatcher {
        if (!this.options.restartsLoseChanges) return this.options.systemWatch(folder, options);
        const watched: WatchedFolder = {contents: new FolderContents(folder, options.depth, options.skipsFolder ?? NO_FOLDER_SKIPPED), options, open: true};
        const watcher = this.options.systemWatch(folder, {...options, changed: path => this.reported(watched, path)});
        this.watched.add(watched);
        this.streamRestarts();
        return {
            close: () => {
                if (!watched.open) return;
                watched.open = false;
                this.watched.delete(watched);
                watcher.close();
                this.streamRestarts();
            },
        };
    }

    private reported(watched: WatchedFolder, path: string | undefined): void {
        if (!watched.open) return;
        if (path === undefined) {
            watched.options.changed(undefined);
            this.announce(watched, watched.contents.changesSinceKnown());
        } else {
            this.announce(watched, watched.contents.skips(path) ? [path] : watched.contents.changesReportedAt(path));
        }
    }

    private announce(watched: WatchedFolder, paths: readonly string[]): void {
        for (const path of paths) {
            if (watched.open) watched.options.changed(path);
        }
    }

    private streamRestarts(): void {
        if (this.watched.size === 0) {
            this.endProbe();
            return;
        }
        if (this.probeScheduled) return;
        this.probeScheduled = true;
        setImmediate(() => {
            this.probeScheduled = false;
            this.endProbe();
            if (this.watched.size > 0) this.startProbe();
        });
    }

    private startProbe(): void {
        try {
            const probe: StreamProbe = {folder: mkdtempSync(join(tmpdir(), PROBE_FOLDER_PREFIX)), watcher: undefined, pulseTimer: undefined};
            this.probe = probe;
            probe.watcher = this.options.systemWatch(probe.folder, {depth: "folder-only", changed: () => this.streamDelivers(probe), failed: () => this.streamDelivers(probe)});
            this.pulse(probe, FIRST_PULSE_INTERVAL_MS, Date.now() + PROBE_LIMIT_MS);
        } catch (error) {
            console.warn(`Could not check that file changes arrive: ${errorText(error)}`);
            this.announceMissedChanges();
        }
    }

    private pulse(probe: StreamProbe, intervalMs: number, deadline: number): void {
        if (Date.now() >= deadline) {
            console.warn(`The system reported no file changes for ${PROBE_LIMIT_MS / 1_000} s`);
            this.streamDelivers(probe);
            return;
        }
        writeFileSync(join(probe.folder, PROBE_FILE), String(intervalMs));
        probe.pulseTimer = setTimeout(() => {
            try {
                this.pulse(probe, Math.min(intervalMs * PULSE_INTERVAL_GROWTH, LONGEST_PULSE_INTERVAL_MS), deadline);
            } catch {
                this.streamDelivers(probe);
            }
        }, intervalMs);
        probe.pulseTimer.unref();
    }

    private streamDelivers(probe: StreamProbe): void {
        if (this.probe !== probe || probe.pulseTimer === undefined) return;
        this.stopPulses(probe);
        this.announceMissedChanges();
    }

    private announceMissedChanges(): void {
        for (const watched of [...this.watched]) this.announce(watched, watched.contents.changesSinceKnown());
    }

    private stopPulses(probe: StreamProbe): void {
        clearTimeout(probe.pulseTimer);
        probe.pulseTimer = undefined;
        rmSync(probe.folder, REMOVE_TREE);
    }

    private endProbe(): void {
        const probe = this.probe;
        if (probe === undefined) return;
        this.probe = undefined;
        this.stopPulses(probe);
        probe.watcher?.close();
    }
}

const processFolderWatching = new FolderWatching({systemWatch: watchWithSystem, restartsLoseChanges: process.platform === PLATFORM_WITH_ONE_EVENT_STREAM});

export function watchFolder(folder: string, options: FolderWatchOptions): FolderWatcher {
    return processFolderWatching.watch(folder, options);
}
