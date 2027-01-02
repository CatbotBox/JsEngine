import type {LoadScenario} from "./loadScenario";

export interface StartServer {
    readonly kind: "startServer";
    readonly scenario: LoadScenario;
}

export interface StartBots {
    readonly kind: "startBots";
    readonly scenario: LoadScenario;
    readonly url: string;
    readonly bots: number;
    readonly watchers: number;
    readonly joinIntervalMs: number;
    readonly seed: number;
}

export interface MeasureNow {
    readonly kind: "measure";
}

export interface ReportNow {
    readonly kind: "report";
}

export type LoadRequest = StartServer | StartBots | MeasureNow | ReportNow;

export interface ServerListening {
    readonly kind: "listening";
    readonly port: number;
}

export interface ServerReport {
    readonly kind: "serverReport";
    readonly measuredMs: number;
    readonly tickDurationsMs: readonly number[];
    readonly tickStartedAtMs: readonly (readonly [tick: number, startedAtMs: number])[];
    readonly cpuMs: number;
    readonly residentBytes: number;
    readonly connections: number;
    readonly ghosts: number;
    readonly deferredGhosts: number;
    readonly inputs: number;
    readonly lateInputs: number;
}

export interface BotsJoined {
    readonly kind: "joined";
    readonly joinMs: readonly number[];
    readonly failures: readonly string[];
}

export interface SeenTick {
    readonly tick: number;
    readonly atMs: number;
}

export interface BotsReport {
    readonly kind: "botsReport";
    readonly downBytesPerSecond: readonly number[];
    readonly upBytesPerSecond: readonly number[];
    readonly arrivals: readonly SeenTick[];
    readonly shown: readonly SeenTick[];
    readonly seenGhosts: readonly number[];
    readonly lostConnections: readonly string[];
    readonly worstBotLatenessMs: number;
    readonly cpuMs: number;
    readonly viewsWithHoles: number;
    readonly views: number;
    readonly privateBytesPerSecond: readonly number[];
    readonly mapBytesPerSecond: readonly number[];
    readonly walkedUnitsPerSecond: readonly number[];
}

export type LoadReport = ServerListening | ServerReport | BotsJoined | BotsReport;

export function tellParent(report: LoadReport): void {
    process.send!(report);
}

export function onRequest(receive: (request: LoadRequest) => void): void {
    process.on("message", message => receive(message as LoadRequest));
}
