import {errorText} from "../../../engine/debugging/errorText";
import type {LastingWorldOffer} from "../../../engine/lastingWorlds";
import type {NetworkTransportConnection, NetworkTransportHandlers} from "../../../engine/network";
import type {HostedGameServerSignOfLife, LastingWorldHealth} from "../../../hosts/server";
import type {StartMatchChild} from "../matches/matchChild";
import type {MatchClock} from "../matches/matchClock";
import {MatchPlayer} from "../matches/matchPlayers";
import type {OpenMatchSocket} from "../matches/matchPlayers";
import {MatchProcess} from "../matches/matchProcess";
import type {MatchProcessLimits} from "../matches/matchProcess";
import type {MatchServerFiles} from "../matches/matchServerFiles";

const MS_PER_SECOND = 1000;
const BYTES_PER_MB = 1024 * 1024;

export const WORLD_PROCESS_LIMITS: MatchProcessLimits = {startTimeoutMs: 60_000, stopGraceMs: 7000, maxMemoryBytes: 1024 * BYTES_PER_MB};
export const RESTART_PAUSES_MS: readonly number[] = [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000];
export const STEADY_AFTER_MS = 60_000;

const NO_CRASHES = 0;
const NO_VERSION = "0";

export const LastingWorldState = {
    Starting: "starting",
    Running: "running",
    WaitingAfterCrash: "waitingAfterCrash",
    Stopping: "stopping",
    Stopped: "stopped",
} as const;

export type LastingWorldState = typeof LastingWorldState[keyof typeof LastingWorldState];

export interface LastingWorldStatus {
    readonly game: string;
    readonly state: LastingWorldState;
    readonly maxPlayers: number;
    readonly runningMs: number;
    readonly crashes: number;
    readonly lastProblemOrNull: string | null;
    readonly hasNewerFiles: boolean;
    readonly residentBytesOrNull: number | null;
    readonly healthOrNull: LastingWorldHealth | null;
    readonly folder: string;
}

export interface LastingWorldOptions {
    readonly game: string;
    readonly folder: string;
    readonly maxPlayers: number;
    readonly filesOf: () => MatchServerFiles | undefined;
    readonly startChild: StartMatchChild;
    readonly openSocket: OpenMatchSocket;
    readonly clock: MatchClock;
}

function unchangingScores(): void {
}

export class LastingWorld {
    private readonly players = new Set<MatchPlayer>();
    private state: LastingWorldState = LastingWorldState.Stopped;
    private process: MatchProcess | undefined;
    private portOrNone: number | undefined;
    private versionOrNone: string | undefined;
    private signOrNone: HostedGameServerSignOfLife | undefined;
    private startedAtMs = 0;
    private crashes = NO_CRASHES;
    private crashesInARow = NO_CRASHES;
    private lastProblem: string | undefined;
    private cancelRestart: (() => void) | undefined;
    private isChanging = false;

    public constructor(private readonly options: LastingWorldOptions) {
    }

    public get offer(): LastingWorldOffer {
        return {version: this.versionOrNone ?? NO_VERSION, isOpen: this.state === LastingWorldState.Running, isFull: this.players.size >= this.options.maxPlayers};
    }

    public get status(): LastingWorldStatus {
        const {game, maxPlayers, folder, clock} = this.options, isRunning = this.state === LastingWorldState.Running;
        return {
            game, maxPlayers, folder,
            state: this.state,
            runningMs: isRunning ? clock.now() - this.startedAtMs : 0,
            crashes: this.crashes,
            lastProblemOrNull: this.lastProblem ?? null,
            hasNewerFiles: isRunning && this.options.filesOf()?.version !== this.versionOrNone,
            residentBytesOrNull: isRunning ? this.signOrNone?.residentBytes ?? null : null,
            healthOrNull: isRunning ? this.signOrNone?.worldOrNone ?? null : null,
        };
    }

    public start(): void {
        if (this.process !== undefined) return;
        this.cancelRestart?.();
        this.state = LastingWorldState.Starting;
        try {
            const files = this.options.filesOf();
            if (files === undefined) throw new Error("its server isn't built; build the site for production");
            this.startProcess(files);
        } catch (error) {
            this.startLater(errorText(error));
        }
    }

    public playerFrom(browser: NetworkTransportConnection, clientOrNone: string | undefined): NetworkTransportHandlers {
        const {openSocket, clock} = this.options;
        if (this.portOrNone === undefined || this.offer.isFull) {
            browser.close();
            return {opened: () => undefined, received: () => undefined, closed: () => undefined};
        }
        const player = new MatchPlayer({
            browser,
            match: openSocket(this.portOrNone, clientOrNone),
            clock,
            dropped: () => undefined,
            left: () => void this.players.delete(player),
        });
        this.players.add(player);
        return player;
    }

    public restart(inSeconds: number): Promise<void> {
        return this.changing(async () => {
            await this.stopAfterNotice(inSeconds);
            this.crashesInARow = NO_CRASHES;
            this.start();
            await this.process?.listening;
            if (this.portOrNone === undefined) throw new Error(`the world of ${this.options.game} did not start: ${this.lastProblem ?? "see the log of the site"}`);
        });
    }

    public stop(inSeconds: number): Promise<void> {
        return this.changing(() => this.stopAfterNotice(inSeconds));
    }

    public async close(): Promise<void> {
        this.cancelRestart?.();
        this.state = LastingWorldState.Stopping;
        await this.process?.stop();
        this.state = LastingWorldState.Stopped;
    }

    public kill(): void {
        this.cancelRestart?.();
        this.state = LastingWorldState.Stopping;
        this.process?.kill();
    }

    private async changing(change: () => Promise<void>): Promise<void> {
        if (this.isChanging) throw new Error(`the world of ${this.options.game} is already stopping or starting again`);
        this.isChanging = true;
        try {
            await change();
        } finally {
            this.isChanging = false;
        }
    }

    private async stopAfterNotice(inSeconds: number): Promise<void> {
        const {clock} = this.options;
        if (inSeconds > 0 && this.state === LastingWorldState.Running) {
            this.process?.announceRestart(inSeconds);
            await new Promise<void>(passed => void clock.after(inSeconds * MS_PER_SECOND, passed));
        }
        await this.close();
    }

    private startProcess(files: MatchServerFiles): void {
        const {game, folder, startChild, clock} = this.options;
        const process = this.process = new MatchProcess({
            files,
            startChild,
            clock,
            limits: WORLD_PROCESS_LIMITS,
            savedWorldFolderOrNone: folder,
            alive: sign => this.signOrNone = sign,
            teamScored: unchangingScores,
            failed: () => this.endPlayers(),
            ended: (_, problem) => this.ended(problem),
        });
        this.signOrNone = undefined;
        void process.listening.then(port => {
            if (port === undefined || this.process !== process || this.state !== LastingWorldState.Starting) return;
            this.portOrNone = port;
            this.versionOrNone = files.version;
            this.startedAtMs = clock.now();
            this.state = LastingWorldState.Running;
            console.log(`the world of ${game} runs (version ${files.version}), saved in ${folder}`);
        });
    }

    private ended(problem: string): void {
        const wasSteady = this.state === LastingWorldState.Running && this.options.clock.now() - this.startedAtMs >= STEADY_AFTER_MS;
        this.process = undefined;
        this.portOrNone = undefined;
        this.endPlayers();
        if (this.state === LastingWorldState.Stopping) return;
        if (wasSteady) this.crashesInARow = NO_CRASHES;
        this.crashes++;
        this.startLater(problem);
    }

    private startLater(problem: string): void {
        const pauseMs = RESTART_PAUSES_MS[Math.min(this.crashesInARow, RESTART_PAUSES_MS.length - 1)];
        this.crashesInARow++;
        this.lastProblem = problem;
        this.state = LastingWorldState.WaitingAfterCrash;
        console.error(`THE WORLD OF ${this.options.game} DOES NOT RUN: ${problem}. It starts again in ${pauseMs / MS_PER_SECOND} s.`);
        this.cancelRestart = this.options.clock.after(pauseMs, () => this.start());
    }

    private endPlayers(): void {
        for (const player of [...this.players]) player.end();
    }
}
