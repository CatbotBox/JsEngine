import {randomBytes} from "crypto";
import type {ProjectServer} from "../../editor/desktop";
import type {EditorEvent, EditorMode} from "../../editor/editorProtocol";
import {openProjectWorld} from "../../editor/model/projectWorldOpening";
import type {OpenedProjectWorld} from "../../editor/model/projectWorldOpening";
import {ProjectWorldFrames} from "../../editor/model/projectWorldFrames";
import {projectWorldTargetChoice} from "../../editor/model/projectWorldTargets";
import {ProjectWorldWorker} from "../../editor/model/projectWorldWorker";
import {FREE_RUNNING} from "../../engine/tasks/runOptions";
import {createTerminalProjectServer, terminalProjectWorldHost} from "../launch/terminalEditorHost";
import {AUTHORIZATION_HEADER, bearerOf, isLiveWorldCall, LIVE_WORLD_HOSTNAME} from "./liveWorldProtocol";
import type {LiveWorldAnswer, LiveWorldCall, LiveWorldStatus} from "./liveWorldProtocol";
import {readLiveWorldRecord, removeLiveWorldRecord, replaceLiveWorldRecord} from "./liveWorldState";
import type {LiveWorldBackend} from "./liveWorldState";
import {errorText} from "../../engine/debugging/errorText";

export interface LiveWorldHostOptions {
    readonly projectFolder: string;
    readonly backend: LiveWorldBackend;
    readonly scenePathOrNull: string | null;
    readonly statePath: string;
    readonly startId: string;
}

export type HostLog = (line: string) => void;

interface SurfaceSize {
    readonly width: number;
    readonly height: number;
}

const TOKEN_BYTES = 24;
const ANY_FREE_PORT = 0;
const MAX_IDLE_TIMEOUT_SECONDS = 255;
const SURFACES: Readonly<Record<LiveWorldBackend, SurfaceSize>> = {cells: {width: 80, height: 24}, pixels: {width: 320, height: 192}};
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_METHOD_NOT_ALLOWED = 405;
const POST = "POST";
const STOP_GRACE_MS = 1000;
const NEXT_TURN_MS = 0;
const NO_TICKS = 0;
const NO_ENTITIES = 0;
const STOPPED: object = {};

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

function answerResponse(answer: LiveWorldAnswer, status: number): Response {
    return Response.json(answer, {status});
}

export class LiveWorldHost {
    public readonly whenStopped: Promise<void>;
    private mode: EditorMode = "edit";
    private worldStoppedErrorOrNull: string | null = null;
    private failureOrNull: string | null = null;
    private stopping = false;
    private projectServer: ProjectServer | undefined;
    private opened: OpenedProjectWorld | undefined;
    private world: ProjectWorldWorker | undefined;
    private httpServer: Bun.Server | undefined;
    private resolveStopped: () => void = () => undefined;
    private readonly token = randomBytes(TOKEN_BYTES).toString("hex");

    public constructor(private readonly options: LiveWorldHostOptions, private readonly log: HostLog) {
        this.whenStopped = new Promise(resolve => {
            this.resolveStopped = resolve;
        });
    }

    public async start(): Promise<boolean> {
        try {
            return await this.startWorld();
        } catch (error) {
            this.log(`could not start the world: ${errorText(error)}`);
            return false;
        }
    }

    public async stop(): Promise<void> {
        if (this.stopping) return;
        this.stopping = true;
        this.releaseWorld();
        removeLiveWorldRecord(this.options.statePath, this.options.startId);
        const server = this.httpServer;
        this.httpServer = undefined;
        if (server !== undefined) await Promise.race([server.stop(), sleep(STOP_GRACE_MS)]);
        this.resolveStopped();
    }

    private releaseWorld(): void {
        this.world?.dispose();
        this.world = undefined;
        this.opened?.events.close();
        this.opened = undefined;
        this.projectServer?.close();
        this.projectServer = undefined;
    }

    private abandoned(): boolean {
        if (this.stopping) this.releaseWorld();
        return this.stopping;
    }

    private async startWorld(): Promise<boolean> {
        const {projectFolder, backend, scenePathOrNull} = this.options;
        const server = this.projectServer = createTerminalProjectServer();
        const host = terminalProjectWorldHost(server);
        const opened = this.opened = await openProjectWorld(host.fetch, projectFolder, projectWorldTargetChoice(backend), (level, text) => this.log(`${level}: ${text}`));
        if (opened === undefined || this.abandoned()) return false;
        const frames = new ProjectWorldFrames(backend);
        frames.show(SURFACES[backend].width, SURFACES[backend].height);
        this.world = await ProjectWorldWorker.start({
            workerUrl: opened.workerUrl,
            runMode: FREE_RUNNING,
            files: opened.files,
            fetch: host.fetch,
            frames,
            spawnWorker: host.spawnWorker,
            createCanvas: host.createCanvas,
            onFrame: (_world, frame) => frame.release(),
            onFailed: (_world, text) => this.fail(text),
        });
        if (this.abandoned()) return false;
        this.world.events.onEvent(event => this.receive(event));
        if (scenePathOrNull !== null) await this.world.client.request({op: "loadScene", sceneText: await opened.files.readText(scenePathOrNull), path: scenePathOrNull});
        if (this.abandoned()) return false;
        this.httpServer = Bun.serve({hostname: LIVE_WORLD_HOSTNAME, port: ANY_FREE_PORT, idleTimeout: MAX_IDLE_TIMEOUT_SECONDS, fetch: request => this.handle(request)});
        return await this.publish(this.httpServer.port);
    }

    private async publish(port: number | undefined): Promise<boolean> {
        const {statePath, startId, projectFolder, backend, scenePathOrNull} = this.options;
        if (port === undefined) throw new Error(`the world's server did not report a port on ${LIVE_WORLD_HOSTNAME}`);
        const claimed = readLiveWorldRecord(statePath);
        if (claimed?.status !== "starting" || claimed.startId !== startId) {
            this.log("another jsengine world command took this project's state while the world started; stopping");
            return false;
        }
        await replaceLiveWorldRecord(statePath, {status: "running", startId, pid: process.pid, projectFolder, backend, scenePathOrNull, port, token: this.token, startedAtMs: Date.now()});
        this.log(`ready on ${LIVE_WORLD_HOSTNAME} port ${port}`);
        return true;
    }

    private fail(text: string): void {
        this.failureOrNull = text;
        this.log(`the world failed: ${text}`);
    }

    private receive(event: EditorEvent): void {
        switch (event.kind) {
            case "modeChanged":
                this.mode = event.mode;
                return;
            case "console":
                this.log(`world ${event.level}: ${event.text}`);
                return;
            case "worldStopped":
                this.worldStoppedErrorOrNull = event.error;
                this.log(`the world stopped: ${event.error}`);
                return;
        }
    }

    private async handle(request: Request): Promise<Response> {
        if (request.method !== POST) return answerResponse({ok: false, error: `send calls with ${POST}`}, HTTP_METHOD_NOT_ALLOWED);
        if (request.headers.get(AUTHORIZATION_HEADER) !== bearerOf(this.token)) return answerResponse({ok: false, error: "wrong or missing token"}, HTTP_UNAUTHORIZED);
        const call: unknown = await request.json().catch(() => undefined);
        if (!isLiveWorldCall(call)) return answerResponse({ok: false, error: "not a jsengine world call"}, HTTP_BAD_REQUEST);
        return Response.json(await this.answer(call));
    }

    private async answer(call: LiveWorldCall): Promise<LiveWorldAnswer> {
        try {
            return {ok: true, result: await this.resultOf(call)};
        } catch (error) {
            return {ok: false, error: errorText(error)};
        }
    }

    private async resultOf(call: LiveWorldCall): Promise<unknown> {
        switch (call.kind) {
            case "editor":
                return await this.runningWorld().client.request(call.request);
            case "status":
                return await this.status();
            case "stop":
                setTimeout(() => void this.stop(), NEXT_TURN_MS);
                return STOPPED;
        }
    }

    private runningWorld(): ProjectWorldWorker {
        const world = this.world;
        if (this.failureOrNull !== null) throw new Error(`the world failed (${this.failureOrNull}); stop it with jsengine world stop and start it again`);
        if (world === undefined) throw new Error("the world is stopping");
        return world;
    }

    private async status(): Promise<LiveWorldStatus> {
        const stats = this.failureOrNull === null ? await this.runningWorld().client.request({op: "getTickStats"}) : undefined;
        return {
            mode: this.mode,
            gameplayTicks: stats?.gameplayTicks ?? NO_TICKS,
            entityCount: stats?.entityCount ?? NO_ENTITIES,
            worldStoppedError: this.worldStoppedErrorOrNull,
            failureOrNull: this.failureOrNull,
        };
    }
}
