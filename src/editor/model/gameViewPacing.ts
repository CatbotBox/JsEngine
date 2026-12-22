import {MS_PER_SECOND} from "../../engine/math/units";

export const GAME_VIEW_PACING_PARAMETER = "gameViewPacing";
export const GAME_VIEW_PACING_LOG_PREFIX = "jsengine game view pacing ";
export const GAME_VIEW_PACING_WARMUP_FRAMES = 120;

export interface GameViewPacingSample {
    readonly shownFrameNumber: number;
    readonly atMs: number;
}

export interface GameViewPacingReport {
    readonly editorFrames: number;
    readonly repeatedFrames: number;
    readonly gameFramesShown: number;
    readonly gameFramesArrived: number;
    readonly editorFramesPerSecond: number;
    readonly gameFramesArrivedPerSecond: number;
}

const NO_FRAMES = 0;
const ONE_FRAME = 1;
const WHOLE_NUMBER = /^\d+$/;
const RATE_DECIMALS = 1;

function perSecond(count: number, elapsedMs: number): number {
    return elapsedMs <= 0 ? NO_FRAMES : Number((count * MS_PER_SECOND / elapsedMs).toFixed(RATE_DECIMALS));
}

export function sampledFramesOf(textOrNone: string | undefined): number | undefined {
    const trimmed = textOrNone?.trim();
    if (trimmed === undefined || !WHOLE_NUMBER.test(trimmed)) return undefined;
    const frames = Number(trimmed);
    return frames > NO_FRAMES ? frames : undefined;
}

export function gameViewPacingText(report: GameViewPacingReport): string {
    return `Game view pacing: ${report.repeatedFrames} of ${report.editorFrames} editor frames repeated the previous game frame `
        + `(${report.editorFramesPerSecond} editor frames/s, ${report.gameFramesArrivedPerSecond} game frames/s arrived, ${report.gameFramesShown} shown)`;
}

export class GameViewPacing {
    private _warmupLeft: number;
    private _previousShownOrNone: number | undefined = undefined;
    private _first: GameViewPacingSample | undefined = undefined;
    private _sampled = NO_FRAMES;
    private _repeated = NO_FRAMES;
    private _shown = NO_FRAMES;
    private _reported = false;

    public constructor(private readonly sampledFrames: number, warmupFrames: number = GAME_VIEW_PACING_WARMUP_FRAMES) {
        this._warmupLeft = warmupFrames;
    }

    public get reported(): boolean {
        return this._reported;
    }

    public sample(sample: GameViewPacingSample): GameViewPacingReport | undefined {
        if (this._reported) return undefined;
        const previousOrNone = this._previousShownOrNone;
        this._previousShownOrNone = sample.shownFrameNumber;
        if (this._warmupLeft > NO_FRAMES || previousOrNone === undefined) {
            this._warmupLeft = Math.max(NO_FRAMES, this._warmupLeft - ONE_FRAME);
            return undefined;
        }
        this._first ??= sample;
        this._sampled++;
        if (sample.shownFrameNumber === previousOrNone) this._repeated++;
        else this._shown++;
        if (this._sampled < this.sampledFrames) return undefined;
        this._reported = true;
        const first = this._first, elapsedMs = sample.atMs - first.atMs, arrived = sample.shownFrameNumber - first.shownFrameNumber;
        return {
            editorFrames: this._sampled,
            repeatedFrames: this._repeated,
            gameFramesShown: this._shown,
            gameFramesArrived: arrived,
            editorFramesPerSecond: perSecond(this._sampled - ONE_FRAME, elapsedMs),
            gameFramesArrivedPerSecond: perSecond(arrived, elapsedMs),
        };
    }
}
