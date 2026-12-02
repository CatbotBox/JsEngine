import type {Entity} from "../../engine/core";
import type {SceneLoadReport} from "../../engine/scene/sceneReports";
import {EDITOR_MESSAGE_TYPE} from "../editorProtocol";
import {isEditorRequestMessage} from "../editorProtocolGuards";
import type {EditorOp, EditorRequest} from "../editorProtocol";
import type {ProjectWorker} from "./projectWorker";

type MessageListener = (event: {readonly data: unknown}) => void;
type ErrorListener = (event: {readonly message?: string}) => void;

export const EMPTY_LOAD_REPORT: SceneLoadReport = {skippedComponentTypes: [], skippedResourceTypes: [], danglingEntityRefs: [], droppedComponents: [], changedSchemas: []};

const FIRST_ENTITY = 1;
const EXPORTED_DOCUMENT = "{}";

function entities(count: number, first: number = FIRST_ENTITY): Entity[] {
    return Array.from({length: count}, (_, index) => (first + index) as unknown as Entity);
}

function answerTo(request: EditorRequest, entityCount: number): unknown {
    switch (request.op) {
        case "listEntities":
            return {entities: entities(entityCount), scenes: [], activeSceneId: 0, editedSceneIds: []};
        case "exportSnapshot":
            return {documentText: EXPORTED_DOCUMENT, mode: "edit", gameplayTicks: 0, entities: entities(entityCount)};
        case "importSnapshot":
            return {entities: entities(entityCount, FIRST_ENTITY + entityCount), report: EMPTY_LOAD_REPORT};
        default:
            return {};
    }
}

export class FakeProjectWorker implements ProjectWorker {
    public readonly posted: unknown[] = [];
    public readonly requestedOps: EditorOp[] = [];
    public readonly failingOps = new Set<EditorOp>();
    public terminated = false;
    private readonly messageListeners: MessageListener[] = [];
    private readonly errorListeners: ErrorListener[] = [];

    public constructor(public readonly url: string, public entityCount: number) {
    }

    public postMessage(message: unknown, _transfer: Transferable[] = []): void {
        this.posted.push(message);
        if (!isEditorRequestMessage(message) || this.terminated) return;
        const {requestId, request} = message;
        this.requestedOps.push(request.op);
        const response = this.failingOps.has(request.op)
            ? {type: EDITOR_MESSAGE_TYPE, requestId, ok: false, error: `${request.op} failed`}
            : {type: EDITOR_MESSAGE_TYPE, requestId, ok: true, result: answerTo(request, this.entityCount)};
        setTimeout(() => this.send(response), 0);
    }

    public addEventListener(type: "message", listener: MessageListener): void;
    public addEventListener(type: "error", listener: ErrorListener): void;
    public addEventListener(type: "message" | "error", listener: MessageListener | ErrorListener): void {
        if (type === "message") this.messageListeners.push(listener as MessageListener);
        else this.errorListeners.push(listener as ErrorListener);
    }

    public terminate(): void {
        this.terminated = true;
    }

    public send(data: unknown): void {
        if (this.terminated) return;
        for (const listener of [...this.messageListeners]) listener({data});
    }

    public ready(): void {
        this.send({type: "ready"});
    }

    public fail(message: string): void {
        for (const listener of [...this.errorListeners]) listener({message});
    }
}
