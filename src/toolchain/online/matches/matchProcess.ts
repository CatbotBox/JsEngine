import type {GameServerFiles} from "../../../editor/desktop";
import type {TeamScoreReport} from "../../../engine/platform";
import {HostedServerReach, isHostedGameServerReport, isHostedGameServerSignOfLife, isHostedGameServerTeamScore} from "../../../hosts/server";
import type {HostedGameServerSignOfLife} from "../../../hosts/server";
import type {MatchChild, MatchChildEnd, StartMatchChild} from "./matchChild";
import type {MatchClock} from "./matchClock";
import {MatchWatch, MAX_MATCH_MEMORY_BYTES} from "./matchWatch";

export const MATCH_START_TIMEOUT_MS = 10_000;
export const MATCH_STOP_GRACE_MS = 1500;
export const TEAM_SCORE_INTERVAL_MS = 5000;

export const MatchEnd = {
    Finished: "finished",
    Crashed: "crashed",
} as const;

export type MatchEnd = typeof MatchEnd[keyof typeof MatchEnd];

export interface MatchProcessLimits {
    readonly startTimeoutMs: number;
    readonly stopGraceMs: number;
    readonly maxMemoryBytes: number;
}

export interface MatchProcessOptions {
    readonly files: GameServerFiles;
    readonly startChild: StartMatchChild;
    readonly clock: MatchClock;
    readonly limits?: MatchProcessLimits;
    readonly savedWorldFolderOrNone?: string;
    readonly alive?: (sign: HostedGameServerSignOfLife) => void;
    readonly teamScored: (report: TeamScoreReport) => void;
    readonly failed: () => void;
    readonly ended: (end: MatchEnd, problem: string) => void;
}

const ANY_FREE_PORT = 0;
const FINISHED_EXIT_CODE = 0;
const FINISHING_SIGNALS: readonly unknown[] = ["SIGINT", "SIGTERM"];
const MATCH_PROCESS_LIMITS: MatchProcessLimits = {startTimeoutMs: MATCH_START_TIMEOUT_MS, stopGraceMs: MATCH_STOP_GRACE_MS, maxMemoryBytes: MAX_MATCH_MEMORY_BYTES};

function endText({exitCodeOrNull, signalOrNull}: MatchChildEnd): string {
    return signalOrNull === null ? `it ended with exit code ${exitCodeOrNull}` : `it was ended by ${signalOrNull}`;
}

export class MatchProcess {
    public readonly listening: Promise<number | undefined>;
    public readonly exited: Promise<void>;
    private readonly limits: MatchProcessLimits;
    private readonly child: MatchChild;
    private readonly watch: MatchWatch;
    private readonly settleListening: (portOrNone: number | undefined) => void;
    private readonly settleExited: () => void;
    private readonly cancelStartDeadline: () => void;
    private isListening = false;
    private takesTeamScoresFromMs = Number.NEGATIVE_INFINITY;
    private cancelKillOrNone: (() => void) | undefined;
    private problemOrNone: string | undefined;

    public constructor(private readonly options: MatchProcessOptions) {
        const {files, startChild, clock, savedWorldFolderOrNone} = options, {startTimeoutMs, maxMemoryBytes} = this.limits = options.limits ?? MATCH_PROCESS_LIMITS;
        const listening = Promise.withResolvers<number | undefined>(), exited = Promise.withResolvers<void>();
        this.listening = listening.promise;
        this.settleListening = listening.resolve;
        this.exited = exited.promise;
        this.settleExited = exited.resolve;
        this.watch = new MatchWatch({clock, maxMemoryBytes, ask: () => this.child.send({kind: "signOfLife"}), giveUp: problem => this.fail(problem)});
        this.child = startChild(files.script, {
            reported: report => this.reported(report),
            wroteErrors: bytes => this.watch.countErrors(bytes),
            ended: end => this.ended(end),
        });
        this.cancelStartDeadline = clock.after(startTimeoutMs, () => this.fail(`it did not start within ${startTimeoutMs} ms`));
        this.child.send({kind: "start", port: ANY_FREE_PORT, directory: files.dataDirectory, reach: HostedServerReach.ThisComputer, ...(savedWorldFolderOrNone === undefined ? {} : {savedWorldFolderOrNone})});
    }

    public get lastErrors(): Promise<string> {
        return this.child.lastErrors;
    }

    public onNextSignOfLife(alive: () => void): void {
        this.watch.onNextSignOfLife(alive);
    }

    public stop(): Promise<void> {
        if (this.cancelKillOrNone === undefined) {
            this.watch.stop();
            this.cancelKillOrNone = this.options.clock.after(this.limits.stopGraceMs, () => this.child.kill());
            this.child.send({kind: "stop"});
        }
        return this.exited;
    }

    public announceRestart(seconds: number): void {
        this.child.send({kind: "announceRestart", seconds});
    }

    public kill(): void {
        this.child.kill();
    }

    private fail(problem: string): void {
        if (this.problemOrNone !== undefined) return;
        this.problemOrNone = problem;
        this.watch.stop();
        this.settleListening(undefined);
        this.child.kill();
        this.options.failed();
    }

    private reported(report: unknown): void {
        this.watch.countReport();
        if (this.problemOrNone !== undefined) return;
        if (isHostedGameServerSignOfLife(report)) {
            this.watch.answered(report.residentBytes);
            this.options.alive?.(report);
        }
        else if (isHostedGameServerTeamScore(report)) this.teamScored(report);
        else if (!this.isListening && isHostedGameServerReport(report)) {
            if (report.kind === "failed") this.fail(report.reason);
            else this.listensOn(report.port);
        }
    }

    private teamScored({group, board, score, details}: TeamScoreReport): void {
        const nowMs = this.options.clock.now();
        if (nowMs < this.takesTeamScoresFromMs) return;
        this.takesTeamScoresFromMs = nowMs + TEAM_SCORE_INTERVAL_MS;
        this.options.teamScored({group, board, score, details});
    }

    private listensOn(port: number): void {
        this.isListening = true;
        this.cancelStartDeadline();
        this.settleListening(port);
        if (this.cancelKillOrNone === undefined) this.watch.start();
    }

    private ended(end: MatchChildEnd): void {
        this.cancelStartDeadline();
        this.cancelKillOrNone?.();
        this.watch.stop();
        this.settleListening(undefined);
        this.settleExited();
        this.options.ended(this.endOf(end), this.problemOrNone ?? endText(end));
    }

    private endOf({exitCodeOrNull, signalOrNull}: MatchChildEnd): MatchEnd {
        if (this.problemOrNone !== undefined) return MatchEnd.Crashed;
        if (this.cancelKillOrNone !== undefined || FINISHING_SIGNALS.includes(signalOrNull)) return MatchEnd.Finished;
        return this.isListening && exitCodeOrNull === FINISHED_EXIT_CODE ? MatchEnd.Finished : MatchEnd.Crashed;
    }
}
