import {spawn} from "child_process";
import type {ChildProcess} from "child_process";
import {createServer} from "net";
import type {AddressInfo} from "net";
import {join, resolve} from "path";
import {bunExecutable, isRunning, printedPort} from "./childServers";
import {MatchVisitor} from "./matchVisitor";
import {scriptedProcessesOf, writeScriptedGame} from "./scriptedMatchServer";
import type {ScriptedBehaviour} from "./scriptedMatchServer";
import {waitUntil} from "./waiting";

const ROOT = resolve(__dirname, "..", "..");
const SITE_SERVER = join(__dirname, "onlineSiteServer.ts");
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const SERVING_LINE = /^serving .* at http:\/\/localhost:(\d+)\//m;
const START_DEADLINE_MS = 30_000;

const children = new Set<ChildProcess>();

function freePort(): Promise<number> {
    return new Promise((found, fail) => {
        const probe = createServer();
        probe.once("error", fail);
        probe.listen(ANY_FREE_PORT, LOOPBACK, () => {
            const {port} = probe.address() as AddressInfo;
            probe.close(() => found(port));
        });
    });
}

export class ServedSite {
    public output = "";

    private constructor(public readonly folder: string, public readonly port: number, private readonly child: ChildProcess) {
        for (const stream of [child.stdout!, child.stderr!]) stream.on("data", (chunk: Buffer) => this.output += chunk.toString());
    }

    public static async start(folder: string, dataFolder = `${folder}-data`, portOrNoneForAnyFree?: number): Promise<ServedSite> {
        const child = spawn(bunExecutable(), [SITE_SERVER, folder, dataFolder], {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: {...process.env, PORT: String(portOrNoneForAnyFree ?? await freePort())}});
        children.add(child);
        const port = await printedPort(child, SERVING_LINE, START_DEADLINE_MS);
        if (port === undefined) throw new Error("the site server did not start");
        return new ServedSite(folder, port, child);
    }

    public static async ofScripted(folder: string, games: Readonly<Record<string, ScriptedBehaviour>>): Promise<ServedSite> {
        for (const [game, behaviour] of Object.entries(games)) writeScriptedGame(folder, game, behaviour);
        return await ServedSite.start(folder);
    }

    public get processId(): number {
        return this.child.pid!;
    }

    public visitor(origin?: string): MatchVisitor {
        return new MatchVisitor(this.port, origin);
    }

    public runningOf(game: string): readonly number[] {
        return scriptedProcessesOf(this.folder, game).filter(isRunning);
    }

    public endsAll(game: string, deadlineMs: number): Promise<boolean> {
        return waitUntil(() => this.runningOf(game).length === 0, deadlineMs);
    }

    public stop(signal: NodeJS.Signals): Promise<string | null> {
        return new Promise(done => {
            this.child.once("exit", (_, by) => done(by));
            this.child.kill(signal);
        });
    }
}

process.on("exit", () => children.forEach(child => child.kill("SIGKILL")));
