import type {BlueprintReport, BlueprintReportRequest, BlueprintReportResponse} from "../../project/blueprintReportApi";
import {BlueprintKeptPalette} from "./blueprintKeptPalette";
import {errorText} from "../../../engine/debugging/errorText";

export type BlueprintReporter = (request: BlueprintReportRequest) => Promise<BlueprintReportResponse>;

export interface BlueprintScheduler {
    schedule(delayMs: number, work: () => void): () => void;
}

interface ReportWaiter {
    readonly afterRequest: number;
    readonly callback: (report: BlueprintReport) => void;
}

export const BLUEPRINT_REPORT_DELAY_MS = 300;

const NOTHING_SCHEDULED = (): void => undefined;

export class BlueprintReportFeed {
    private readonly inFlight = new Set<Promise<void>>();
    private readonly palette = new BlueprintKeptPalette();
    private waiters: readonly ReportWaiter[] = [];
    private latest = 0;
    private cancelScheduled = NOTHING_SCHEDULED;
    private scheduled = false;
    private shown: BlueprintReport | undefined;
    private failure: string | undefined;

    public constructor(private readonly reporter: BlueprintReporter, private readonly scheduler: BlueprintScheduler, private readonly requestOf: () => BlueprintReportRequest | undefined, private readonly arrived: () => void) {
    }

    public get report(): BlueprintReport | undefined {
        return this.shown;
    }

    public get error(): string | undefined {
        return this.failure;
    }

    public get waiting(): boolean {
        return this.scheduled || this.inFlight.size > 0;
    }

    public afterNextReport(callback: (report: BlueprintReport) => void): void {
        this.waiters = [...this.waiters, {afterRequest: this.latest, callback}];
    }

    public requestSoon(): void {
        this.unschedule();
        this.scheduled = true;
        this.cancelScheduled = this.scheduler.schedule(BLUEPRINT_REPORT_DELAY_MS, () => this.requestNow());
    }

    public requestNow(): void {
        this.unschedule();
        const asked = this.requestOf();
        if (asked === undefined) return;
        const request = this.palette.requestWithKey(asked);
        const number = ++this.latest;
        const work = Promise.resolve().then(() => this.reporter(request)).then(response => {
            if (number !== this.latest) return;
            const report = this.palette.filledOrUndefined(response);
            if (report === undefined) return this.requestNow();
            this.shown = report;
            this.failure = undefined;
            const due = this.waiters.filter(waiter => waiter.afterRequest < number);
            this.waiters = this.waiters.filter(waiter => !due.includes(waiter));
            for (const waiter of due) waiter.callback(report);
            this.arrived();
        }, (error: unknown) => {
            if (number !== this.latest) return;
            this.failure = errorText(error);
            this.arrived();
        });
        this.inFlight.add(work);
        const finished = (): void => {
            this.inFlight.delete(work);
        };
        work.then(finished, finished);
    }

    public async whenSettled(): Promise<void> {
        while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight]);
    }

    public dispose(): void {
        this.unschedule();
        this.waiters = [];
        this.latest++;
    }

    private unschedule(): void {
        this.cancelScheduled();
        this.cancelScheduled = NOTHING_SCHEDULED;
        this.scheduled = false;
    }
}
