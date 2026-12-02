import type {GameTarget} from "../project/editorSettings";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {serveProjectFiles} from "../project/projectFileServing";
import type {ProjectFileServing} from "../project/projectFileServing";
import {EditorClient, PROJECT_WORKER_REQUEST_TIMEOUT_MS} from "./editorClient";
import {WorkerEditorEvents} from "./workerEditorEvents";
import type {ProjectWorker, ProjectWorkerFactory} from "./projectWorker";

export interface ProjectWorldWorkerStart {
    readonly workerUrl: string;
    readonly gameTarget: GameTarget;
    readonly files: ProjectFileSystem;
    readonly spawnWorker: ProjectWorkerFactory;
    readonly onFailed: (world: ProjectWorldWorker, text: string) => void;
}

export const HEADLESS_CELL_SURFACE = {kind: "cells", columns: 80, rows: 24} as const;
export const HEADLESS_PIXEL_SURFACE = {kind: "pixels", widthPx: 320, heightPx: 180} as const;

const INIT_MESSAGE_TYPE = "init";
const READY_MESSAGE_TYPE = "ready";
const ERROR_MESSAGE_TYPE = "error";
const QUIT_MESSAGE_TYPE = "quit";
const QUIT_TEXT = "the game quit";
const WORKER_FAILED_TEXT = "the editor worker failed";

type HeadlessSurface = typeof HEADLESS_CELL_SURFACE | typeof HEADLESS_PIXEL_SURFACE;

interface WorldMessageFields {
    readonly type?: unknown;
    readonly message?: unknown;
}

function fieldsOf(data: unknown): WorldMessageFields {
    return typeof data === "object" && data !== null ? data as WorldMessageFields : {};
}

function headlessSurfaceFor(gameTarget: GameTarget): HeadlessSurface | undefined {
    switch (gameTarget.backend) {
        case "cells":
            return HEADLESS_CELL_SURFACE;
        case "pixels":
            return HEADLESS_PIXEL_SURFACE;
        case "gpu":
            return undefined;
    }
}

export class ProjectWorldWorker {
    private disposed = false;

    private constructor(private readonly worker: ProjectWorker, private readonly fileServing: ProjectFileServing, public readonly client: EditorClient, public readonly events: WorkerEditorEvents) {
    }

    public static start(start: ProjectWorldWorkerStart): Promise<ProjectWorldWorker> {
        const surface = headlessSurfaceFor(start.gameTarget);
        if (surface === undefined) return Promise.reject(new Error(`the editor app has no surface for the ${start.gameTarget.backend} backend yet`));
        const worker = start.spawnWorker(start.workerUrl);
        const events = new WorkerEditorEvents(worker);
        const fileServing = serveProjectFiles(worker, start.files);
        return new Promise<ProjectWorldWorker>((resolve, reject) => {
            let world: ProjectWorldWorker | undefined;
            let failedToStart = false;
            const fail = (text: string): void => {
                if (world !== undefined) {
                    if (!world.disposed) start.onFailed(world, text);
                    return;
                }
                if (failedToStart) return;
                failedToStart = true;
                fileServing.dispose();
                worker.terminate();
                reject(new Error(text));
            };
            worker.addEventListener("message", event => {
                const fields = fieldsOf(event.data);
                if (fields.type === READY_MESSAGE_TYPE && world === undefined && !failedToStart) {
                    world = new ProjectWorldWorker(worker, fileServing, new EditorClient(worker, {timeoutMs: PROJECT_WORKER_REQUEST_TIMEOUT_MS}), events);
                    resolve(world);
                } else if (fields.type === ERROR_MESSAGE_TYPE) {
                    fail(String(fields.message));
                } else if (fields.type === QUIT_MESSAGE_TYPE) {
                    fail(QUIT_TEXT);
                }
            });
            worker.addEventListener("error", event => fail(event.message ?? WORKER_FAILED_TEXT));
            worker.postMessage({type: INIT_MESSAGE_TYPE, surface});
        });
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.client.close();
        this.fileServing.dispose();
        this.worker.terminate();
    }
}
