import type {ProjectWorldChange} from "./projectPlayWorld";

export const REPEATED_FAILURE_MS = 10_000;

export type WorldRestart = Extract<ProjectWorldChange, "started" | "startedFromOlder">;

interface LatestRestart {
    readonly restart: WorldRestart;
    settledAtMs: number | undefined;
}

export class WorldRestarts {
    private latest: LatestRestart | undefined;

    public forget(): void {
        this.latest = undefined;
    }

    public started(restart: WorldRestart): (nowMs: number) => void {
        const latest: LatestRestart = {restart, settledAtMs: undefined};
        this.latest = latest;
        return nowMs => {
            latest.settledAtMs = nowMs;
        };
    }

    public afterEditingFailed(lastAnsweredMs: number): WorldRestart | undefined {
        const latest = this.latest;
        if (latest === undefined || (latest.settledAtMs !== undefined && lastAnsweredMs - latest.settledAtMs >= REPEATED_FAILURE_MS)) return "started";
        return latest.restart === "started" ? "startedFromOlder" : undefined;
    }
}
