import type {Entity} from "@jsengine/engine/core";
import type {EditorBlueprintTraceEvent, EditorMode} from "../../editorProtocol";
import {BlueprintDebugSession} from "../../model/blueprintDebugSession";
import type {BlueprintDebugReport} from "../../model/blueprintDebugSession";
import type {BlueprintBreakpoint, BlueprintTraceValues} from "../../model/blueprintDebugTraces";
import {BlueprintDebugWatch} from "../../model/blueprintDebugWatch";
import type {BlueprintEditor} from "../../model/blueprints";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {entityLabel} from "../../model/fieldValueText";
import type {ProjectPlayWorld} from "../../model/projectPlayWorld";

export interface ShownBlueprintDebug {
    readonly trace: EditorBlueprintTraceEvent | undefined;
    readonly hitNodeId: string | undefined;

    ran(nodeId: string): boolean;

    valuesOf(nodeId: string): BlueprintTraceValues | undefined;

    hasBreakpoint(nodeId: string): boolean;
}

export const PAUSED_AT_PREFIX = "Paused at ";
export const TRACING_PREFIX = "Tracing ";

const EDIT_MODE: EditorMode = "edit";
const FIRST_OWNER = null;
const NO_NAME = null;

export function selectedOwnerOf(workspace: EditorWorkspace, graph: string): Entity | undefined {
    const selected = workspace.primary;
    return selected !== undefined && workspace.summaryOf(selected)?.componentTypeNames.includes(graph) === true ? selected : undefined;
}

export class EditorAppBlueprintDebug {
    public readonly session: BlueprintDebugSession;
    public readonly watch: BlueprintDebugWatch;
    private mode: EditorMode = EDIT_MODE;
    private framedHit: BlueprintBreakpoint | undefined;

    public constructor(world: ProjectPlayWorld, report: BlueprintDebugReport) {
        this.session = new BlueprintDebugSession(world, report);
        this.watch = new BlueprintDebugWatch(this.session);
    }

    public get hit(): BlueprintBreakpoint | undefined {
        const hit = this.session.hitBreakpoint;
        return hit !== undefined && this.mode !== EDIT_MODE && this.watch.watched?.graph === hit.graph ? hit : undefined;
    }

    public follow(editorOrNone: BlueprintEditor | undefined, mode: EditorMode, workspaceOrNone: EditorWorkspace | undefined): string | undefined {
        this.mode = mode;
        const graph = editorOrNone?.document?.component.name;
        void this.watch.show(editorOrNone === undefined || graph === undefined ? undefined : {path: editorOrNone.path, graph});
        if (graph !== undefined && workspaceOrNone !== undefined) void this.watch.followSelection(selectedOwnerOf(workspaceOrNone, graph));
        const hit = this.hit;
        if (hit === this.framedHit) return undefined;
        this.framedHit = hit;
        return hit?.nodeId;
    }

    public traceOf(editor: BlueprintEditor): EditorBlueprintTraceEvent | undefined {
        const watched = this.watch.watched;
        return watched?.path !== editor.path || this.mode === EDIT_MODE ? undefined : this.session.traceOf(watched.graph);
    }

    public shownOf(editor: BlueprintEditor): ShownBlueprintDebug {
        const trace = this.traceOf(editor), watch = this.watch, path = editor.path;
        const nodes = new Map((trace?.nodes ?? []).map(node => [node.id, node]));
        return {
            trace,
            hitNodeId: trace === undefined ? undefined : this.hit?.nodeId,
            ran: nodeId => nodes.has(nodeId),
            valuesOf: nodeId => nodes.get(nodeId)?.values,
            hasBreakpoint: nodeId => watch.hasBreakpoint(path, nodeId),
        };
    }

    public statusOf(editor: BlueprintEditor, workspaceOrNone: EditorWorkspace | undefined): string | undefined {
        const watched = this.watch.watched;
        if (watched?.path !== editor.path || this.mode === EDIT_MODE) return undefined;
        const hit = this.hit;
        if (hit !== undefined) return PAUSED_AT_PREFIX + (editor.layout?.byId.get(hit.nodeId)?.title ?? hit.nodeId);
        const trace = this.session.traceOf(watched.graph);
        const entity = trace === undefined ? this.session.debugEntityOf(watched.graph) : trace.entity;
        if (entity !== FIRST_OWNER) return TRACING_PREFIX + entityLabel(entity, workspaceOrNone?.summaryOf(entity)?.name ?? NO_NAME);
        return trace === undefined ? `${TRACING_PREFIX}the first entity with ${watched.graph}` : `No entity has ${watched.graph} to trace`;
    }

    public clear(): void {
        void this.watch.clear();
        this.framedHit = undefined;
    }
}
