import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {join} from "path";
import type {SavedWorldStatus} from "../../../src/engine/savedWorlds";
import {bunExecutable} from "../childServers";
import {waitUntil} from "../waiting";

export const SECOND_MS = 1000;

const SERVER_SCRIPT = join(__dirname, "itemWorldServer.ts");
const ANSWER_LIMIT_MS = 30_000;
const POLL_MS = 1;
const MS_PER_MINUTE = 60_000;
const LIMIT_EXIT_CODE = 1;
const runningServers = new Set<ItemWorldServer>();

export function endAfterMinutes(minutes: number, cleanUp: () => void): void {
    setTimeout(() => {
        console.error(`FAIL stopped: it ran into its limit of ${minutes} minutes`);
        for (const {child} of runningServers) child.kill("SIGKILL");
        cleanUp();
        process.exit(LIMIT_EXIT_CODE);
    }, minutes * MS_PER_MINUTE).unref();
}

export enum ItemWorldMode {
    Normal = "normal",
    SaveWithoutPause = "saveWithoutPause",
    SlowDisk = "slowDisk",
    CrashInAMove = "crashInAMove",
}

export interface LoadedReport {
    readonly kind: "loaded";
    readonly isNew: boolean;
    readonly items: number;
    readonly differentItems: number;
    readonly expectedItems: number;
    readonly savedAtMs: number;
    readonly records: number;
}

export interface SecondReport extends SavedWorldStatus {
    readonly kind: "second";
    readonly ticks: number;
    readonly longestGapMs: number;
}

export type ItemWorldReport = LoadedReport | SecondReport | {readonly kind: "saving", readonly records: number} | {readonly kind: "saved"};

export class ItemWorldServer {
    public readonly child: ChildProcess;
    public readonly seconds: SecondReport[] = [];
    private readonly _ended: Promise<number | null>;
    public output = "";
    public loaded: LoadedReport | undefined;
    public isSaving = false;
    public saves = 0;
    public hasEnded = false;
    private _unfinishedLine = "";

    public constructor(folder: string, mode: ItemWorldMode, seed: number, script: string = SERVER_SCRIPT) {
        this.child = spawn(bunExecutable(), [script, mode, `${seed}`], {env: {...process.env, JSENGINE_SAVED_WORLD: folder}, stdio: ["ignore", "pipe", "pipe"]});
        runningServers.add(this);
        this.child.stdout!.on("data", (bytes: Buffer) => this.read(bytes.toString()));
        this.child.stderr!.on("data", (bytes: Buffer) => {
            this.output += bytes.toString();
        });
        this._ended = new Promise(resolve => this.child.on("close", exitCode => {
            this.hasEnded = true;
            runningServers.delete(this);
            resolve(exitCode);
        }));
    }

    public async loadedReport(): Promise<LoadedReport> {
        await waitUntil(() => this.loaded !== undefined || this.hasEnded, ANSWER_LIMIT_MS, {pollIntervalMs: POLL_MS});
        if (this.loaded === undefined) throw new Error(`the server didn't load its world: ${this.output}`);
        return this.loaded;
    }

    public async kill(): Promise<number> {
        const killedAtMs = Date.now();
        this.child.kill("SIGKILL");
        await this.exitCodeWithin(ANSWER_LIMIT_MS);
        return killedAtMs;
    }

    public async exitCodeWithin(limitMs: number): Promise<number | null> {
        if (await waitUntil(() => this.hasEnded, limitMs, {pollIntervalMs: POLL_MS})) return await this._ended;
        this.child.kill("SIGKILL");
        throw new Error(`the server didn't end within ${limitMs} ms: ${this.output}`);
    }

    private read(text: string): void {
        const lines = (this._unfinishedLine + text).split("\n");
        this._unfinishedLine = lines.pop()!;
        for (const line of lines) this.readLine(line);
    }

    private readLine(line: string): void {
        if (!line.startsWith("{")) {
            this.output += `${line}\n`;
            return;
        }
        const report = JSON.parse(line) as ItemWorldReport;
        if (report.kind === "loaded") this.loaded = report;
        else if (report.kind === "second") this.seconds.push(report);
        else {
            this.isSaving = report.kind === "saving";
            if (report.kind === "saved") this.saves++;
        }
    }
}
