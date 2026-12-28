import type {MatchClock} from "./matchClock";

const BYTES_PER_MB = 1024 * 1024;

export const SIGN_OF_LIFE_INTERVAL_MS = 2000;
export const MATCH_SILENCE_MS = 10_000;
export const MAX_MATCH_MEMORY_BYTES = 512 * BYTES_PER_MB;
export const MAX_REPORTS_PER_INTERVAL = 100;
export const MAX_ERROR_BYTES_PER_INTERVAL = BYTES_PER_MB;

const MAX_UNANSWERED_QUESTIONS = MATCH_SILENCE_MS / SIGN_OF_LIFE_INTERVAL_MS;

export interface MatchWatchOptions {
    readonly clock: MatchClock;
    readonly ask: () => void;
    readonly giveUp: (problem: string) => void;
}

export class MatchWatch {
    private unansweredQuestions = 0;
    private reports = 0;
    private errorBytes = 0;
    private cancelQuestionOrNone: (() => void) | undefined;

    public constructor(private readonly options: MatchWatchOptions) {
    }

    public start(): void {
        this.cancelQuestionOrNone = this.options.clock.after(SIGN_OF_LIFE_INTERVAL_MS, () => this.question());
    }

    public stop(): void {
        this.cancelQuestionOrNone?.();
    }

    public answered(residentBytes: number): void {
        this.unansweredQuestions = 0;
        if (residentBytes > MAX_MATCH_MEMORY_BYTES) this.options.giveUp(`it used ${Math.round(residentBytes / BYTES_PER_MB)} MB of memory`);
    }

    public countReport(): void {
        this.reports++;
        if (this.reports > MAX_REPORTS_PER_INTERVAL) this.options.giveUp("it sent the site too many messages");
    }

    public countErrors(bytes: number): void {
        this.errorBytes += bytes;
        if (this.errorBytes > MAX_ERROR_BYTES_PER_INTERVAL) this.options.giveUp("it printed too many errors");
    }

    private question(): void {
        if (this.unansweredQuestions >= MAX_UNANSWERED_QUESTIONS) {
            this.options.giveUp(`it gave no sign of life for ${MATCH_SILENCE_MS} ms`);
            return;
        }
        this.unansweredQuestions++;
        this.reports = 0;
        this.errorBytes = 0;
        this.start();
        this.options.ask();
    }
}
