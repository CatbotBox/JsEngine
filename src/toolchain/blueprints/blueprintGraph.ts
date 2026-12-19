import {BLUEPRINT_PIN_SEPARATOR} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintNode} from "../../engine/blueprints/blueprintDocument";
import {isAssetPath, isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import {describeJson} from "../../engine/scene/sceneDocument";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {BlueprintFieldReference, BlueprintNodeDefinition, EventNodeDefinition, NodeSettings} from "./blueprintNodeDefinition";
import {BLUEPRINT_NODES} from "./blueprintNodes";
import {identifierFrom, upperFirst} from "./blueprintNames";
import {linkAccepts, literalFits, PENDING_ENTITY} from "./blueprintPins";
import {checkPredictedNode} from "./blueprintPrediction";
import type {BlueprintPin, BlueprintPinType, PinDirection} from "./blueprintPins";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintBody} from "./blueprintGraphBodies";
import type {BlueprintScope} from "./blueprintScope";
import {NodeSettingsResolver} from "./blueprintSetup";

export interface ResolvedNode {
    readonly node: BlueprintNode;
    readonly definition: BlueprintNodeDefinition;
    readonly pins: ReadonlyMap<string, BlueprintPin>;
    readonly settings: NodeSettings;
}

export interface ResolvedEvent extends ResolvedNode {
    readonly definition: EventNodeDefinition;
}

export interface PinEnd {
    readonly nodeId: string;
    readonly pin: string;
}

export interface BlueprintGraph {
    readonly nodes: ReadonlyMap<string, ResolvedNode>;
    readonly events: readonly ResolvedEvent[];
    readonly execTargets: ReadonlyMap<string, PinEnd>;
    readonly dataSources: ReadonlyMap<string, PinEnd>;
    readonly readOutputs: ReadonlySet<string>;
    readonly literalAssets: ReadonlyMap<string, BlueprintFieldReference>;
}

type VisitState = "visiting" | "visited";

const NO_PATHS: ReadonlySet<string> = new Set<string>();

export function pinKey(nodeId: string, pin: string): string {
    return `${nodeId}${BLUEPRINT_PIN_SEPARATOR}${pin}`;
}

export function pinEndOf(text: string): PinEnd {
    const [nodeId, pin] = text.split(BLUEPRINT_PIN_SEPARATOR);
    return {nodeId, pin};
}

function describePinType(type: BlueprintPinType): string {
    if (type === PENDING_ENTITY) return "pending entity";
    return type === "exec" ? "execution" : type;
}

function pinNames(resolved: ResolvedNode, direction: PinDirection): string {
    const names = [...resolved.pins.values()].filter(pin => pin.direction === direction).map(pin => pin.name);
    return names.length === 0 ? "none" : names.join(", ");
}

function isEvent(resolved: ResolvedNode): resolved is ResolvedEvent {
    return resolved.definition.kind === "event";
}

class GraphResolver {
    private readonly nodes = new Map<string, ResolvedNode>();
    private readonly documentNodeIds: ReadonlySet<string>;
    private readonly execTargets = new Map<string, PinEnd>();
    private readonly dataSources = new Map<string, PinEnd>();
    private readonly linkedInputs = new Set<string>();
    private readonly successors = new Map<string, string[]>();
    private readonly literalAssets = new Map<string, BlueprintFieldReference>();

    public constructor(private readonly scope: BlueprintScope, private readonly problems: BlueprintProblems, private readonly body: BlueprintBody) {
        this.documentNodeIds = new Set(body.nodes.map(node => node.id));
    }

    public resolve(): BlueprintGraph {
        for (const node of this.body.nodes) this.setUp(node);
        this.body.links.forEach(([from, to], index) => this.link(index, pinEndOf(from), pinEndOf(to)));
        for (const resolved of this.nodes.values()) {
            this.checkInputs(resolved);
            this.collectLiteralAssets(resolved);
            checkPredictedNode(resolved, this.scope, this.problems, pin => this.linkedInputs.has(pinKey(resolved.node.id, pin)));
        }
        this.checkCycles();
        return {
            nodes: this.nodes,
            events: [...this.nodes.values()].filter(isEvent),
            execTargets: this.execTargets,
            dataSources: this.dataSources,
            readOutputs: new Set([...this.dataSources.values()].map(end => pinKey(end.nodeId, end.pin))),
            literalAssets: this.literalAssets,
        };
    }

    private setUp(node: BlueprintNode): void {
        const definition = BLUEPRINT_NODES.get(node.type);
        if (definition === undefined) {
            this.problems.node(node.id, node.type, `no node type is named ${node.type}${closeMatchHint(node.type, BLUEPRINT_NODES.keys())}`);
            return;
        }
        if (definition.kind === "event" && this.body.kind === "function") {
            this.problems.node(node.id, node.type, `${node.type} is an event, and events start execution in the graph's system, not in the function ${this.body.graphFunction.name}`);
            return;
        }
        const resolver = new NodeSettingsResolver(node, this.scope, this.problems, this.body);
        const pins = definition.pins(resolver);
        if (pins === undefined) return;
        const resolved: ResolvedNode = {node, definition, pins: new Map(pins.map(pin => [pin.name, pin])), settings: resolver.settings};
        this.checkValues(resolved);
        this.nodes.set(node.id, resolved);
    }

    private checkValues(resolved: ResolvedNode): void {
        const {node, definition, pins} = resolved;
        for (const [key, value] of Object.entries(node.values)) {
            if (definition.settings.includes(key)) continue;
            const pin = pins.get(key);
            if (pin === undefined || pin.direction !== "in" || pin.type === "exec") {
                this.problems.node(node.id, `values.${key}`, `${node.type} has no setting or data input named ${key}`);
            } else if (!literalFits(pin.type, value)) {
                this.problems.node(node.id, `values.${key}`, `${key} takes ${describePinType(pin.type)}, got ${describeJson(value)}`);
            }
        }
    }

    private link(index: number, from: PinEnd, to: PinEnd): void {
        const subject = this.body.kind === "function" ? `functions[${this.body.index}].links[${index}]` : `links[${index}]`;
        for (const end of [from, to]) {
            if (this.documentNodeIds.has(end.nodeId)) continue;
            const other = end === from ? to : from;
            const message = `${pinKey(end.nodeId, end.pin)} names no node${closeMatchHint(end.nodeId, this.documentNodeIds)}`;
            if (this.documentNodeIds.has(other.nodeId)) this.problems.node(other.nodeId, subject, message);
            else this.problems.graph(subject, message);
            return;
        }
        this.linkedInputs.add(pinKey(to.nodeId, to.pin));
        const source = this.nodes.get(from.nodeId), target = this.nodes.get(to.nodeId);
        if (source === undefined || target === undefined) return;
        const output = this.pinOf(source, from, "out"), input = this.pinOf(target, to, "in");
        if (output === undefined || input === undefined) return;
        if (!linkAccepts(output.type, input.type)) {
            const given = output.type === PENDING_ENTITY
                ? "a pending entity, which exists only after the next command buffer playback; only structural nodes take it"
                : describePinType(output.type);
            this.problems.node(to.nodeId, pinKey(to.nodeId, to.pin), `takes ${describePinType(input.type)}, and ${pinKey(from.nodeId, from.pin)} gives ${given}`);
            return;
        }
        if (output.type === "exec") this.linkExec(from, to);
        else this.linkData(from, to);
    }

    private pinOf(resolved: ResolvedNode, end: PinEnd, direction: PinDirection): BlueprintPin | undefined {
        const pin = resolved.pins.get(end.pin);
        if (pin !== undefined && pin.direction === direction) return pin;
        const role = direction === "out" ? "output" : "input";
        const listed = `its ${role}s are ${pinNames(resolved, direction)}`;
        this.problems.node(end.nodeId, pinKey(end.nodeId, end.pin), `${resolved.node.type} has no ${role} named ${end.pin}; ${listed}`);
        return undefined;
    }

    private linkExec(from: PinEnd, to: PinEnd): void {
        const key = pinKey(from.nodeId, from.pin);
        const existing = this.execTargets.get(key);
        if (existing !== undefined) {
            this.problems.node(from.nodeId, key, `already continues to ${pinKey(existing.nodeId, existing.pin)}; an execution output links to one input`);
            return;
        }
        this.execTargets.set(key, to);
        this.addSuccessor(from.nodeId, to.nodeId);
    }

    private linkData(from: PinEnd, to: PinEnd): void {
        const key = pinKey(to.nodeId, to.pin);
        const existing = this.dataSources.get(key);
        if (existing !== undefined) {
            this.problems.node(to.nodeId, key, `already takes ${pinKey(existing.nodeId, existing.pin)}; a data input links to one output`);
            return;
        }
        this.dataSources.set(key, from);
        this.addSuccessor(from.nodeId, to.nodeId);
    }

    private addSuccessor(from: string, to: string): void {
        this.successors.set(from, [...(this.successors.get(from) ?? []), to]);
    }

    private checkInputs(resolved: ResolvedNode): void {
        const {node} = resolved;
        for (const pin of resolved.pins.values()) {
            const isRequiredData = pin.direction === "in" && pin.type !== "exec" && pin.fallback === undefined && pin.optional !== true;
            if (!isRequiredData || this.linkedInputs.has(pinKey(node.id, pin.name)) || Object.hasOwn(node.values, pin.name)) continue;
            this.problems.node(node.id, pinKey(node.id, pin.name), "needs a link or a value");
        }
    }

    private collectLiteralAssets(resolved: ResolvedNode): void {
        const {node} = resolved;
        for (const pin of resolved.pins.values()) {
            const key = pinKey(node.id, pin.name), path = node.values[pin.name];
            if (pin.direction !== "in" || !isBlueprintAssetType(pin.type) || this.linkedInputs.has(key) || !isAssetPath(path)) continue;
            const known = this.scope.catalog.assets.get(pin.type) ?? NO_PATHS;
            if (!known.has(path)) {
                this.problems.node(node.id, `values.${pin.name}`, `no ${pin.type} file is named ${path}${closeMatchHint(path, known)}`);
                continue;
            }
            this.literalAssets.set(key, this.scope.declareOwnAssetField(identifierFrom(`${node.id}${upperFirst(pin.name)}`), pin.type, path));
        }
    }

    private checkCycles(): void {
        const states = new Map<string, VisitState>();
        const path: string[] = [];
        const visit = (nodeId: string): void => {
            states.set(nodeId, "visiting");
            path.push(nodeId);
            for (const next of this.successors.get(nodeId) ?? []) {
                const state = states.get(next);
                if (state === "visiting") {
                    const cycle = [...path.slice(path.indexOf(next)), next].join(" -> ");
                    this.problems.node(next, next, `is part of a cycle: ${cycle}`);
                } else if (state === undefined) {
                    visit(next);
                }
            }
            path.pop();
            states.set(nodeId, "visited");
        };
        for (const nodeId of this.nodes.keys()) if (!states.has(nodeId)) visit(nodeId);
    }
}

export function resolveBlueprintGraph(scope: BlueprintScope, problems: BlueprintProblems, body: BlueprintBody): BlueprintGraph {
    return new GraphResolver(scope, problems, body).resolve();
}
