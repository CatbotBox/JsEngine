import {FolderPicking} from "./folderPicking";
import type {FolderSource} from "./folderPicking";
import {newProjectFolderPath, newProjectRequestProblem, NO_PROJECT_CREATION} from "./newProjectForm";
import type {NewProjectRequest} from "./newProjectForm";
import {forgetRecentProject, readRecentProjects, rememberRecentProject} from "./recentProjects";
import type {KeyValueStorage, RecentProject} from "./recentProjects";
import type {LibraryProject} from "../project/projectLibraryApi";
import type {ProjectLibraryModel} from "./projectLibraryModel";
import {errorText} from "../../engine/debugging/errorText";

export type ProjectOpening =
    | {readonly kind: "opened", readonly path: string, readonly name: string, readonly isInLibrary?: boolean}
    | {readonly kind: "failed", readonly problem: string}
    | {readonly kind: "needsPairing", readonly problem: string};

export type ProjectServerProbe =
    | {readonly kind: "local"}
    | {readonly kind: "refused", readonly problem: string}
    | {readonly kind: "shared", readonly label: string}
    | {readonly kind: "inPage", readonly library: ProjectLibraryModel};

export interface ProjectOpener {
    open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening>;
    probe?(): Promise<ProjectServerProbe>;
    create?(projectFolder: string, request: NewProjectRequest): Promise<ProjectOpening>;
    folders?(): Promise<FolderSource | undefined>;
}

export type ProjectStartPhase = "choosing" | "opening" | "opened";

export type ProjectOpenedFrom = "startScreen" | "launch";

export const FOLDER_PATH_NEEDED = "Type the project folder's path first";
export const PAIRING_CODE_NEEDED = "Type the code the owner of the project gave you first";

const LOCAL_SERVER: ProjectServerProbe = {kind: "local"};

export class ProjectStart {
    public readonly folders = new FolderPicking();
    private _phase: ProjectStartPhase = "choosing";
    private _openedFrom: ProjectOpenedFrom = "startScreen";
    private _problem: string | undefined;
    private _opening = "";
    private _pairingNeeded = false;
    private _newProjectShown = false;
    private _creating = false;
    private _newProjectProblem: string | undefined;
    private _recent: readonly RecentProject[];
    private _probed = false;
    private _library: ProjectLibraryModel | undefined;

    public constructor(private readonly _storage: KeyValueStorage | undefined, private readonly _nowMs: () => number) {
        this._recent = readRecentProjects(_storage);
    }

    public get phase(): ProjectStartPhase {
        return this._phase;
    }

    public get problem(): string | undefined {
        return this._problem;
    }

    public get openingPath(): string {
        return this._opening;
    }

    public get pairingNeeded(): boolean {
        return this._pairingNeeded;
    }

    public get newProjectShown(): boolean {
        return this._newProjectShown && this.screenShown;
    }

    public get creating(): boolean {
        return this._creating;
    }

    public get newProjectProblem(): string | undefined {
        return this._newProjectProblem;
    }

    public openNewProject(): void {
        this._newProjectShown = true;
        this._newProjectProblem = undefined;
    }

    public closeNewProject(): void {
        this._newProjectShown = false;
        this._newProjectProblem = undefined;
        this.folders.cancel();
    }

    public get recent(): readonly RecentProject[] {
        return this._recent;
    }

    public get probed(): boolean {
        return this._probed;
    }

    public get library(): ProjectLibraryModel | undefined {
        return this._library;
    }

    public async openNext(chosen: Promise<LibraryProject | undefined>, opener: ProjectOpener): Promise<void> {
        const project = await chosen;
        if (project !== undefined) await this.open(project.id, opener);
    }

    public get screenShown(): boolean {
        return this._phase === "choosing" || (this._phase === "opening" && this._openedFrom === "startScreen");
    }

    public close(): void {
        if (this._phase !== "opened") return;
        this._phase = "choosing";
        this._openedFrom = "startScreen";
        this._problem = undefined;
        this._pairingNeeded = false;
        this._newProjectShown = false;
        this._recent = readRecentProjects(this._storage);
        void this._library?.refresh().catch(() => undefined);
    }

    public forget(path: string): void {
        this._recent = forgetRecentProject(this._storage, path);
    }

    public async begin(launchedPath: string, pairingCodeOrNone: string | undefined, opener: ProjectOpener): Promise<void> {
        if (launchedPath.trim().length > 0) {
            await this.open(launchedPath, opener, "launch", pairingCodeOrNone);
            await this.probe(opener);
            return;
        }
        const probe = await this.probe(opener);
        if (probe.kind === "shared") await this.open(probe.label, opener, "launch", pairingCodeOrNone);
        else if (probe.kind === "refused" && this._phase === "choosing") this._problem ??= probe.problem;
    }

    private async probe(opener: ProjectOpener): Promise<ProjectServerProbe> {
        const probe = await (opener.probe?.() ?? Promise.resolve(LOCAL_SERVER)).catch((): ProjectServerProbe => LOCAL_SERVER);
        if (probe.kind === "inPage") {
            this._library = probe.library;
            await probe.library.refresh().catch((error: unknown) => this._problem = errorText(error));
        }
        this._probed = true;
        return probe;
    }

    public async pair(code: string, opener: ProjectOpener): Promise<void> {
        if (this._phase !== "choosing") return;
        if (code.trim().length === 0) {
            this._problem = PAIRING_CODE_NEEDED;
            return;
        }
        await this.open(this._opening, opener, "startScreen", code);
    }

    public async open(path: string, opener: ProjectOpener, openedFrom: ProjectOpenedFrom = "startScreen", pairingCodeOrNone?: string): Promise<void> {
        if (this._phase !== "choosing") return;
        const folder = path.trim();
        if (folder.length === 0) {
            this._problem = FOLDER_PATH_NEEDED;
            return;
        }
        this._openedFrom = openedFrom;
        const opening = await this.attempt(folder, () => opener.open(folder, pairingCodeOrNone));
        this._pairingNeeded = opening.kind === "needsPairing";
        if (opening.kind !== "opened") this._problem = opening.problem;
    }

    public async browse(typedPath: string, opener: ProjectOpener): Promise<void> {
        this._problem = undefined;
        const problem = await this.picked(typedPath, opener, path => void this.open(path, opener));
        if (problem !== undefined) this._problem = problem;
    }

    public async browseNewProjectParent(typedPath: string, opener: ProjectOpener, chosen: (path: string) => void): Promise<void> {
        this._newProjectProblem = undefined;
        const problem = await this.picked(typedPath, opener, chosen);
        if (problem !== undefined) this._newProjectProblem = problem;
    }

    public async create(request: NewProjectRequest, opener: ProjectOpener): Promise<void> {
        if (this._phase !== "choosing") return;
        const create = opener.create;
        this._newProjectProblem = newProjectRequestProblem(request) ?? (create === undefined ? NO_PROJECT_CREATION : undefined);
        if (this._newProjectProblem !== undefined || create === undefined) return;
        const folder = newProjectFolderPath(request);
        this._openedFrom = "startScreen";
        this._creating = true;
        const opening = await this.attempt(folder, () => create.call(opener, folder, request));
        this._creating = false;
        if (opening.kind !== "opened") this._newProjectProblem = opening.problem;
    }

    private async picked(typedPath: string, opener: ProjectOpener, chosen: (path: string) => void): Promise<string | undefined> {
        if (this._phase !== "choosing") return undefined;
        try {
            return await this.folders.begin(await opener.folders?.(), typedPath, chosen);
        } catch (error) {
            return errorText(error);
        }
    }

    private async attempt(folder: string, opening: () => Promise<ProjectOpening>): Promise<ProjectOpening> {
        this._phase = "opening";
        this._problem = undefined;
        this._opening = folder;
        const opened = await opening().catch((error: unknown): ProjectOpening => ({kind: "failed", problem: errorText(error)}));
        if (opened.kind !== "opened") {
            this._phase = "choosing";
            return opened;
        }
        if (opened.isInLibrary !== true) this._recent = rememberRecentProject(this._storage, opened.path, opened.name, this._nowMs());
        this._newProjectShown = false;
        this._phase = "opened";
        return opened;
    }
}
