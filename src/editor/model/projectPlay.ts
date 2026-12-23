import type {EditorEvent, EditorMode, EditorServiceState} from "../editorProtocol";
import type {EditorNoticeLevel, EditorPlaySessions} from "./editorSession";
import {pauseToggleTarget, playStateText, playToggleLabel, playToggleProblem, playToggleTarget, worldStoppedReason, worldStoppedText} from "./playModeRules";
import {PROJECT_WORLD_NOT_RUNNING} from "./projectPlayWorld";
import type {ProjectPlayWorld, ProjectWorldChange} from "./projectPlayWorld";
import {errorText} from "../../engine/debugging/errorText";

export type ProjectPlayReport = (level: EditorNoticeLevel, text: string) => void;

export type ProjectSceneLoads = () => Promise<void>;

export const PLAY_TICK_REFRESH_MS = 250;

const EDIT_MODE: EditorMode = "edit";
const PLAY_MODE: EditorMode = "play";
const NO_GAMEPLAY_TICKS = 0;
const NO_ELAPSED_MS = 0;

function ignoreRefreshFailure(): void {
}

function nothingLoading(): Promise<void> {
    return Promise.resolve();
}

export class ProjectPlay {
    private _mode: EditorMode = EDIT_MODE;
    private _gameplayTicks = NO_GAMEPLAY_TICKS;
    private _worldStoppedError: string | null = null;
    private queue: Promise<void> = Promise.resolve();
    private sinceTickRefreshMs = NO_ELAPSED_MS;
    private refreshingTicks = false;

    public constructor(private readonly world: ProjectPlayWorld, private readonly report: ProjectPlayReport, private readonly sceneLoads: ProjectSceneLoads = nothingLoading) {
    }

    public get mode(): EditorMode {
        return this._mode;
    }

    public get gameplayTicks(): number {
        return this._gameplayTicks;
    }

    public get playLabel(): string {
        return playToggleLabel(this._mode);
    }

    public get playProblem(): string | undefined {
        return this.notRunningProblem() ?? playToggleProblem(this._mode, this._worldStoppedError);
    }

    public get pauseProblem(): string | undefined {
        return this.notRunningProblem() ?? worldStoppedReason(this._worldStoppedError);
    }

    public get stepProblem(): string | undefined {
        return this.pauseProblem;
    }

    public get stateText(): string {
        if (!this.world.running) return PROJECT_WORLD_NOT_RUNNING;
        const error = this._worldStoppedError;
        return error === null ? playStateText({mode: this._mode, gameplayTicks: this._gameplayTicks}) : worldStoppedText(error);
    }

    public togglePlay(): Promise<void> {
        return this.setMode(this.playProblem, playToggleTarget(this._mode));
    }

    public togglePause(): Promise<void> {
        return this.setMode(this.pauseProblem, pauseToggleTarget(this._mode));
    }

    public step(): Promise<void> {
        return this.stepProblem === undefined ? this.run(() => this.world.request({op: "step"}), sessions => sessions.stepped()) : this.queue;
    }

    public refreshTicks(elapsedMs: number): void {
        if (this._mode !== PLAY_MODE || !this.world.running) {
            this.sinceTickRefreshMs = NO_ELAPSED_MS;
            return;
        }
        this.sinceTickRefreshMs += elapsedMs;
        if (this.sinceTickRefreshMs < PLAY_TICK_REFRESH_MS || this.refreshingTicks) return;
        this.sinceTickRefreshMs = NO_ELAPSED_MS;
        this.refreshingTicks = true;
        this.world.request({op: "getTickStats"}).then(stats => {
            if (this._mode === PLAY_MODE) this._gameplayTicks = stats.gameplayTicks;
        }, ignoreRefreshFailure).finally(() => this.refreshingTicks = false);
    }

    public receive(event: EditorEvent): void {
        if (event.kind === "modeChanged") this.apply(event.mode, event.gameplayTicks);
        else if (event.kind === "worldStopped") this._worldStoppedError = event.error;
    }

    public worldChanged(change: ProjectWorldChange): void {
        this._worldStoppedError = null;
        if (change !== "reloaded") this.apply(EDIT_MODE, NO_GAMEPLAY_TICKS);
    }

    private notRunningProblem(): string | undefined {
        return this.world.running ? undefined : PROJECT_WORLD_NOT_RUNNING;
    }

    private setMode(problem: string | undefined, mode: EditorMode): Promise<void> {
        if (problem !== undefined) return this.queue;
        return this.run(async () => {
            if (mode === EDIT_MODE) await this.world.playSessions?.leavingPlay();
            return await this.world.request({op: "setMode", mode});
        }, sessions => sessions.modeApplied(this._mode));
    }

    private run(request: () => Promise<EditorServiceState>, followPlaySessions: (sessions: EditorPlaySessions) => Promise<void>): Promise<void> {
        const result = this.queue.then(async () => {
            await this.sceneLoads();
            const state = await request();
            this.apply(state.mode, state.gameplayTicks);
            this._worldStoppedError = state.worldStoppedError;
            const sessions = this.world.playSessions;
            if (sessions !== undefined) await followPlaySessions(sessions);
        }).catch(error => this.report("error", errorText(error)));
        this.queue = result;
        return result;
    }

    private apply(mode: EditorMode, gameplayTicks: number): void {
        this._mode = mode;
        this._gameplayTicks = gameplayTicks;
    }
}
