import type {Entity} from "../../engine/core";
import type {SceneLoadReport} from "../../engine/scene/sceneReports";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {isEditorRequestMessage} from "../editorProtocolGuards";
import type {EditorNetworkStats, EditorOp, EditorRecordRef, EditorRequest, ListEntitiesResult} from "../editorProtocol";
import {asCompleteList} from "./fakeEntityListChanges";
import type {ProjectWorker} from "./projectWorker";
import {pulseIdOf, pulseMessage} from "./worldPulseMessages";

type MessageListener = (event: {readonly data: unknown}) => void;
type ErrorListener = (event: {readonly message?: string}) => void;
type CloseListener = () => void;

export const EMPTY_LOAD_REPORT: SceneLoadReport = {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: [], droppedComponents: [], changedSchemas: []};

const FIRST_ENTITY = 1;
const FIRST_RECORD_ID = 1;
const FAKE_WORKER_SCENE_ID = 1;
const EXPORTED_DOCUMENT = "{}";

function entities(count: number, first: number = FIRST_ENTITY): Entity[] {
    return Array.from({length: count}, (_, index) => (first + index) as unknown as Entity);
}

function records(count: number): EditorRecordRef[] {
    return Array.from({length: count}, (_, index) => ({sceneId: FAKE_WORKER_SCENE_ID, recordId: FIRST_RECORD_ID + index}));
}

function inOrder<T>(items: T[], reversed: boolean): T[] {
    return reversed ? items.reverse() : items;
}

function listing(entityCount: number): unknown {
    return {entities: entities(entityCount), scenes: [], nextRecordIds: [], activeSceneId: 0, editedSceneIds: []};
}

function answerTo(request: EditorRequest, worker: FakeProjectWorker): unknown {
    const entityCount = worker.entityCount;
    switch (request.op) {
        case "listEntities":
            return listing(entityCount);
        case "listEntityChanges":
            return asCompleteList(listing(entityCount) as unknown as ListEntitiesResult);
        case "exportSnapshot":
            return {documentText: EXPORTED_DOCUMENT, mode: "edit", gameplayTicks: 0, entities: entities(entityCount), records: records(entityCount), nextRecordIds: [], tookMs: 0};
        case "importSnapshot":
            return {
                entities: inOrder(entities(entityCount, FIRST_ENTITY + entityCount), worker.importsInReverse),
                records: inOrder(records(entityCount), worker.importsInReverse),
                report: EMPTY_LOAD_REPORT,
            };
        case "startNetworkServer":
            return {listening: worker.hostsNetworkSessions};
        case "getNetworkStats":
            return {stats: worker.networkStats};
        default:
            return {};
    }
}

export class FakeProjectWorker implements ProjectWorker {
    public readonly posted: unknown[] = [];
    public readonly requestedOps: EditorOp[] = [];
    public readonly failingOps = new Set<EditorOp>();
    public terminated = false;
    public importsInReverse = false;
    public hostsNetworkSessions = true;
    public hanging = false;
    public networkStats: EditorNetworkStats | null = null;
    private latestPulse: number | undefined;
    private readonly messageListeners: MessageListener[] = [];
    private readonly errorListeners: ErrorListener[] = [];
    private readonly closeListeners: CloseListener[] = [];

    public constructor(public readonly url: string, public entityCount: number) {
    }

    public postMessage(message: unknown, _transfer: Transferable[] = []): void {
        const pulse = pulseIdOf(message);
        if (pulse !== undefined) {
            this.latestPulse = pulse;
            if (!this.hanging) this.send(pulseMessage(pulse));
            return;
        }
        this.posted.push(message);
        if (!isEditorRequestMessage(message) || this.terminated || this.hanging) return;
        const {requestId, request} = message;
        this.requestedOps.push(request.op);
        const response = this.failingOps.has(request.op)
            ? {type: EDITOR_MESSAGE_TYPE, requestId, ok: false, error: `${request.op} failed`}
            : {type: EDITOR_MESSAGE_TYPE, requestId, ok: true, result: answerTo(request, this)};
        setTimeout(() => this.send(response), 0);
    }

    public addEventListener(type: "message", listener: MessageListener): void;
    public addEventListener(type: "error", listener: ErrorListener): void;
    public addEventListener(type: "close", listener: CloseListener): void;
    public addEventListener(type: "message" | "error" | "close", listener: MessageListener | ErrorListener | CloseListener): void {
        if (type === "message") this.messageListeners.push(listener as MessageListener);
        else if (type === "close") this.closeListeners.push(listener as CloseListener);
        else this.errorListeners.push(listener as ErrorListener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public send(data: unknown): void {
        if (this.terminated) return;
        for (const listener of [...this.messageListeners]) listener({data});
    }

    public answerAgain(): void {
        this.hanging = false;
        if (this.latestPulse !== undefined) this.send(pulseMessage(this.latestPulse));
    }

    public ready(): void {
        this.send({type: "ready"});
    }

    public fail(message: string): void {
        for (const listener of [...this.errorListeners]) listener({message});
    }

    public end(): void {
        for (const listener of [...this.closeListeners]) listener();
    }
}
