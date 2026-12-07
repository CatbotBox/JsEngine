import type {EditorRequest, EditorResultOf} from "../../editor/editorProtocol";
import {PROJECT_WORKER_REQUEST_TIMEOUT_MS} from "../../editor/model/editorClient";
import {CliError} from "../cliArguments";
import {AUTHORIZATION_HEADER, bearerOf, isLiveWorldAnswer, LIVE_WORLD_HOSTNAME, liveWorldUrl} from "./liveWorldProtocol";
import type {LiveWorldCall, LiveWorldStatus} from "./liveWorldProtocol";
import {isProcessAlive, lookUpLiveWorld, removeLiveWorldRecord} from "./liveWorldState";
import type {LiveWorldFiles, LiveWorldRecord, RunningLiveWorld} from "./liveWorldState";

export interface LiveWorldProject {
    readonly folder: string;
    readonly label: string;
    readonly commandSuffix: string;
    readonly files: LiveWorldFiles;
}

const CALL_MARGIN_MS = 10_000;
const MS_PER_SECOND = 1000;
const HTTP_UNAUTHORIZED = 401;
const TIMEOUT_ERROR_NAMES: readonly string[] = ["TimeoutError", "AbortError"];
const JSON_CONTENT_TYPE = "application/json";
const POST = "POST";

export const LIVE_WORLD_CALL_TIMEOUT_MS = PROJECT_WORKER_REQUEST_TIMEOUT_MS + CALL_MARGIN_MS;

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function isTimeout(error: unknown): boolean {
    return error instanceof Error && TIMEOUT_ERROR_NAMES.includes(error.name);
}

export function startHint(project: LiveWorldProject): string {
    return `jsengine world start${project.commandSuffix}`;
}

export function staleWorldText(project: LiveWorldProject, record: LiveWorldRecord): string {
    return `the world for ${project.label} is no longer running (process ${record.pid} ended); removed its state; start it again with ${startHint(project)}`;
}

export class LiveWorldConnection {
    public constructor(public readonly project: LiveWorldProject, public readonly record: RunningLiveWorld) {
    }

    public async call(call: LiveWorldCall): Promise<unknown> {
        const {port, token} = this.record;
        let response: Response;
        try {
            response = await fetch(liveWorldUrl(port), {
                method: POST,
                headers: {[AUTHORIZATION_HEADER]: bearerOf(token), "Content-Type": JSON_CONTENT_TYPE},
                body: JSON.stringify(call),
                signal: AbortSignal.timeout(LIVE_WORLD_CALL_TIMEOUT_MS),
            });
        } catch (error) {
            if (isTimeout(error)) throw new CliError(`the world for ${this.project.label} did not answer within ${LIVE_WORLD_CALL_TIMEOUT_MS / MS_PER_SECOND} s; it may still be busy (jsengine world stop${this.project.commandSuffix} ends it)`);
            throw this.unreachable(messageOf(error));
        }
        if (response.status === HTTP_UNAUTHORIZED) throw this.unreachable("it refused the token in the state file");
        const answer: unknown = await response.json().catch(() => undefined);
        if (!isLiveWorldAnswer(answer)) throw new CliError(`the world for ${this.project.label} answered HTTP ${response.status} without a result`);
        if (!answer.ok) throw new CliError(answer.error);
        return answer.result;
    }

    public async request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        return await this.call({kind: "editor", request}) as EditorResultOf<R>;
    }

    public async status(): Promise<LiveWorldStatus> {
        return await this.call({kind: "status"}) as LiveWorldStatus;
    }

    private unreachable(reason: string): CliError {
        const {pid, port, startId} = this.record;
        removeLiveWorldRecord(this.project.files.statePath, startId);
        const stillRuns = isProcessAlive(pid) ? `; process ${pid} still runs, end it yourself if it is the world` : "";
        return new CliError(`the world for ${this.project.label} does not answer on ${LIVE_WORLD_HOSTNAME} port ${port} (${reason}); removed its state${stillRuns}; start it again with ${startHint(this.project)}`);
    }
}

export function connectLiveWorld(project: LiveWorldProject): LiveWorldConnection {
    const found = lookUpLiveWorld(project.files.statePath);
    switch (found.kind) {
        case "none":
            throw new CliError(`no world runs for ${project.label}; start one with ${startHint(project)}`);
        case "stale":
            throw new CliError(staleWorldText(project, found.record));
        case "live":
            if (found.record.status === "starting") throw new CliError(`the world for ${project.label} is still starting (process ${found.record.pid}); try again once jsengine world start returns`);
            return new LiveWorldConnection(project, found.record);
    }
}
