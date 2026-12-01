import {DEFAULT_GAME_TARGET, sameGameTarget} from "../project/editorSettings";
import type {GameTarget} from "../project/editorSettings";
import type {HttpFetch} from "../project/httpProjectFileSystem";
import {isBuildFailedEvent, isRebuiltEvent, PROJECT_EVENT_BUILD_FAILED, PROJECT_EVENT_REBUILT} from "../project/projectServerApi";
import type {StreamingFetch} from "../project/serverEvents";
import type {EditorNoticeLevel} from "./editorSession";
import {errorText} from "./errorText";
import {RELOAD_FAILED_SUMMARY, RELOADING_SUMMARY, reloadIntoSession, reloadNotices} from "./hotReload";
import {openProjectWorld} from "./projectWorldOpening";
import type {OpenedProjectWorld} from "./projectWorldOpening";
import {ProjectWorldWorker} from "./projectWorldWorker";
import type {ProjectWorkerFactory} from "./projectWorker";

export const PROJECT_WORLD_TARGET: GameTarget = DEFAULT_GAME_TARGET;

export interface ProjectWorldHost {
    readonly fetch: HttpFetch & StreamingFetch;
    readonly spawnWorker: ProjectWorkerFactory;
}

export interface ProjectWorldSessionOptions extends ProjectWorldHost {
    readonly projectPath: string;
    readonly report: (level: EditorNoticeLevel, text: string) => void;
}

const LINE_BREAK = "\n";

export class ProjectWorldSession {
    private project: OpenedProjectWorld | undefined;
    private current: ProjectWorldWorker | undefined;
    private starting = false;
    private reloading = false;
    private queuedWorkerUrl: string | undefined;
    private disposed = false;

    public constructor(private readonly options: ProjectWorldSessionOptions) {
    }

    public async open(): Promise<void> {
        const project = await openProjectWorld(this.options.fetch, this.options.projectPath, PROJECT_WORLD_TARGET, (level, text) => this.report(level, text));
        if (project === undefined || this.disposed) return;
        this.project = project;
        project.events.on(PROJECT_EVENT_REBUILT, data => {
            if (isRebuiltEvent(data) && sameGameTarget(data.gameTarget, PROJECT_WORLD_TARGET)) this.rebuilt(data.workerUrl);
        });
        project.events.on(PROJECT_EVENT_BUILD_FAILED, data => {
            if (isBuildFailedEvent(data)) this.report("error", `The game code did not build:${LINE_BREAK}${data.errors.join(LINE_BREAK)}`);
        });
        await this.startWorld(project, project.workerUrl);
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.queuedWorkerUrl = undefined;
        this.project?.events.close();
        this.current?.dispose();
        this.current = undefined;
    }

    private report(level: EditorNoticeLevel, text: string): void {
        if (!this.disposed) this.options.report(level, text);
    }

    private spawnWorld(project: OpenedProjectWorld, workerUrl: string): Promise<ProjectWorldWorker> {
        const {spawnWorker} = this.options;
        return ProjectWorldWorker.start({workerUrl, gameTarget: PROJECT_WORLD_TARGET, files: project.files, spawnWorker, onFailed: (world, text) => this.worldFailed(project, world, text)});
    }

    private worldFailed(project: OpenedProjectWorld, world: ProjectWorldWorker, text: string): void {
        this.report("error", `${project.name} stopped: ${text}`);
        if (this.current !== world) return;
        this.current = undefined;
        world.dispose();
    }

    private async startWorld(project: OpenedProjectWorld, workerUrl: string): Promise<void> {
        this.starting = true;
        this.report("info", `Starting ${project.name}...`);
        try {
            const world = await this.spawnWorld(project, workerUrl);
            if (this.disposed) {
                world.dispose();
                return;
            }
            this.current = world;
            const {entities} = await world.client.request({op: "listEntities"});
            this.report("info", `Loaded ${project.name}: ${entities.length} entities`);
        } catch (error) {
            this.report("error", `Could not start ${project.name}: ${errorText(error)}`);
        } finally {
            this.starting = false;
            this.runQueuedReload();
        }
    }

    private rebuilt(workerUrl: string): void {
        const project = this.project;
        if (this.disposed || project === undefined) return;
        if (this.starting || this.reloading) this.queuedWorkerUrl = workerUrl;
        else if (this.current === undefined) void this.startWorld(project, workerUrl);
        else void this.reload(project, this.current, workerUrl);
    }

    private async reload(project: OpenedProjectWorld, previous: ProjectWorldWorker, workerUrl: string): Promise<void> {
        this.reloading = true;
        this.report("info", RELOADING_SUMMARY);
        try {
            const reloaded = await reloadIntoSession(previous.client, () => this.spawnWorld(project, workerUrl));
            if (this.disposed) {
                reloaded.session.dispose();
                return;
            }
            this.current = reloaded.session;
            previous.dispose();
            for (const notice of reloadNotices(reloaded.imported.report, reloaded.imported.entities.length)) this.report(notice.level, notice.text);
        } catch (error) {
            this.report("error", `${RELOAD_FAILED_SUMMARY}, the previous game code keeps running: ${errorText(error)}`);
        } finally {
            this.reloading = false;
            this.runQueuedReload();
        }
    }

    private runQueuedReload(): void {
        const queued = this.queuedWorkerUrl;
        if (queued === undefined) return;
        this.queuedWorkerUrl = undefined;
        this.rebuilt(queued);
    }
}
