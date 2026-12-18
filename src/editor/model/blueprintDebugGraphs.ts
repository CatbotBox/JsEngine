import type {Entity} from "../../engine/core";
import type {SetBlueprintDebugRequest} from "../editorProtocol";
import type {EntityRemap} from "./editorSession";
import type {ProjectWorldChange} from "./projectPlayWorld";

export interface GraphDebug {
    readonly entity: Entity | null;
    readonly breakpoints: ReadonlySet<string>;
}

const FIRST_OWNER = null;
const UNWATCHED: GraphDebug = {entity: FIRST_OWNER, breakpoints: new Set()};

export class BlueprintDebugGraphs {
    private readonly graphs = new Map<string, GraphDebug>();

    public get watched(): readonly string[] {
        return [...this.graphs.keys()];
    }

    public has(graph: string): boolean {
        return this.graphs.has(graph);
    }

    public debugOf(graph: string): GraphDebug {
        return this.graphs.get(graph) ?? UNWATCHED;
    }

    public withBreakpointToggled(graph: string, nodeId: string): GraphDebug {
        const breakpoints = new Set(this.debugOf(graph).breakpoints);
        if (!breakpoints.delete(nodeId)) breakpoints.add(nodeId);
        return {...this.debugOf(graph), breakpoints};
    }

    public set(graph: string, debug: GraphDebug): void {
        this.graphs.set(graph, debug);
    }

    public delete(graph: string): boolean {
        return this.graphs.delete(graph);
    }

    public worldChanged(change: ProjectWorldChange, remap: EntityRemap): void {
        for (const [graph, debug] of this.graphs) {
            const entity = change === "reloaded" && debug.entity !== FIRST_OWNER ? remap.get(debug.entity) ?? debug.entity : FIRST_OWNER;
            this.graphs.set(graph, {...debug, entity});
        }
    }

    public requestOf(graph: string): SetBlueprintDebugRequest | undefined {
        const debug = this.graphs.get(graph);
        return debug === undefined ? undefined : {op: "setBlueprintDebug", graph, entity: debug.entity, breakpoints: [...debug.breakpoints]};
    }
}
