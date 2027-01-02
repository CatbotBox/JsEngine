import {join} from "path";
import {loadResultOf} from "./loadResult";
import type {LoadResult} from "./loadResult";
import type {BotsJoined, BotsReport, LoadReport, LoadRequest, ServerListening, ServerReport} from "./loadMessages";
import type {LoadScenario} from "./loadScenario";

const SERVER_SCRIPT = join(__dirname, "loadServer.ts");
const BOTS_SCRIPT = join(__dirname, "loadBots.ts");
const BUN_FLAGS: readonly string[] = ["--no-orphans"];
const SETTLE_MS = 4000;
const END_SIGNAL = "SIGTERM";

export interface LoadRunOptions {
    readonly botProcesses: number;
    readonly watchers: number;
    readonly joinsPerSecond: number;
    readonly measuredSeconds: number;
    readonly settleMs?: number;
    readonly profileFolderOrNone?: string;
}

const MS_PER_SECOND = 1000;

type ReportOfKind<K extends LoadReport["kind"]> = Extract<LoadReport, {kind: K}>;

class LoadProcess {
    private readonly waiting = new Map<LoadReport["kind"], (report: LoadReport) => void>();
    private readonly child: Bun.Subprocess;

    public constructor(script: string, flags: readonly string[] = []) {
        this.child = Bun.spawn([process.execPath, ...BUN_FLAGS, ...flags, script], {
            stdio: ["ignore", "inherit", "inherit"],
            ipc: message => {
                const report = message as LoadReport;
                this.waiting.get(report.kind)?.(report);
            },
        });
    }

    public ask<K extends LoadReport["kind"]>(request: LoadRequest, answer: K): Promise<ReportOfKind<K>> {
        const answered = new Promise<ReportOfKind<K>>((resolve, reject) => {
            this.waiting.set(answer, report => resolve(report as ReportOfKind<K>));
            void this.child.exited.then(code => reject(new Error(`a process of the load test ended with code ${code} before it answered`)));
        });
        this.tell(request);
        return answered;
    }

    public tell(request: LoadRequest): void {
        this.child.send(request);
    }

    public async end(): Promise<void> {
        this.child.kill(END_SIGNAL);
        await this.child.exited;
    }
}

function profileFlags(folderOrNone: string | undefined, {players, place}: LoadScenario): readonly string[] {
    return folderOrNone === undefined ? [] : ["--cpu-prof", `--cpu-prof-dir=${folderOrNone}`, `--cpu-prof-name=${place}-${players}.cpuprofile`];
}

function partsOf(total: number, parts: number): number[] {
    return Array.from({length: parts}, (_, index) => Math.floor((total + index) / parts));
}

export async function runLoad(scenario: LoadScenario, options: LoadRunOptions): Promise<LoadResult> {
    const {botProcesses, watchers, joinsPerSecond, measuredSeconds, settleMs = SETTLE_MS, profileFolderOrNone} = options;
    const server = new LoadProcess(SERVER_SCRIPT, profileFlags(profileFolderOrNone, scenario)), groups: LoadProcess[] = [];
    try {
        const {port}: ServerListening = await server.ask({kind: "startServer", scenario}, "listening");
        const usedProcesses = Math.min(botProcesses, scenario.players), watchersPerProcess = partsOf(Math.min(watchers, scenario.players), usedProcesses);
        const joins: BotsJoined[] = await Promise.all(partsOf(scenario.players, usedProcesses).map((bots, index) => {
            const group = new LoadProcess(BOTS_SCRIPT);
            groups.push(group);
            return group.ask({
                kind: "startBots",
                scenario,
                url: `ws://127.0.0.1:${port}`,
                bots,
                watchers: watchersPerProcess[index],
                joinIntervalMs: usedProcesses * MS_PER_SECOND / joinsPerSecond,
                seed: index,
            }, "joined");
        }));
        await Bun.sleep(settleMs);
        for (const measured of [server, ...groups]) measured.tell({kind: "measure"});
        await Bun.sleep(measuredSeconds * MS_PER_SECOND);
        const reports: BotsReport[] = await Promise.all(groups.map(group => group.ask({kind: "report"}, "botsReport")));
        const serverReport: ServerReport = await server.ask({kind: "report"}, "serverReport");
        return loadResultOf(scenario, serverReport, joins, reports);
    } finally {
        for (const group of groups) await group.end();
        await server.end();
    }
}
