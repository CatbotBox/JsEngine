import {errorText} from "./errorText";
import {forgetRecentProject, readRecentProjects, rememberRecentProject} from "./recentProjects";
import type {KeyValueStorage, RecentProject} from "./recentProjects";

export type ProjectOpening =
    | {readonly kind: "opened", readonly path: string, readonly name: string}
    | {readonly kind: "failed", readonly problem: string}
    | {readonly kind: "needsPairing", readonly problem: string};

export type ProjectServerProbe =
    | {readonly kind: "local"}
    | {readonly kind: "shared", readonly label: string};

export interface ProjectOpener {
    open(projectPath: string, pairingCodeOrNone?: string): Promise<ProjectOpening>;
    probe?(): Promise<ProjectServerProbe>;
}

export type ProjectStartPhase = "choosing" | "opening" | "opened";

export type ProjectOpenedFrom = "startScreen" | "launch";

export const FOLDER_PATH_NEEDED = "Type the project folder's path first";
export const PAIRING_CODE_NEEDED = "Type the pairing code the sharing editor printed first";

const LOCAL_SERVER: ProjectServerProbe = {kind: "local"};

export class ProjectStart {
    private _phase: ProjectStartPhase = "choosing";
    private _openedFrom: ProjectOpenedFrom = "startScreen";
    private _problem: string | undefined;
    private _opening = "";
    private _pairingNeeded = false;
    private _recent: readonly RecentProject[];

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

    public get recent(): readonly RecentProject[] {
        return this._recent;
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
        this._recent = readRecentProjects(this._storage);
    }

    public forget(path: string): void {
        this._recent = forgetRecentProject(this._storage, path);
    }

    public async begin(launchedPath: string, pairingCodeOrNone: string | undefined, opener: ProjectOpener): Promise<void> {
        if (launchedPath.trim().length > 0) {
            await this.open(launchedPath, opener, "launch", pairingCodeOrNone);
            return;
        }
        const probe = await (opener.probe?.() ?? Promise.resolve(LOCAL_SERVER)).catch((): ProjectServerProbe => LOCAL_SERVER);
        if (probe.kind === "shared") await this.open(probe.label, opener, "launch", pairingCodeOrNone);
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
        this._phase = "opening";
        this._openedFrom = openedFrom;
        this._problem = undefined;
        this._opening = folder;
        const opening = await opener.open(folder, pairingCodeOrNone).catch((error: unknown): ProjectOpening => ({kind: "failed", problem: errorText(error)}));
        this._pairingNeeded = opening.kind === "needsPairing";
        if (opening.kind !== "opened") {
            this._phase = "choosing";
            this._problem = opening.problem;
            return;
        }
        this._recent = rememberRecentProject(this._storage, opening.path, opening.name, this._nowMs());
        this._phase = "opened";
    }
}
