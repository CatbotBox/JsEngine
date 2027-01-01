import type {BlueprintLink, BlueprintNode, BlueprintSettings} from "../../engine/blueprints/blueprintDocument";
import {isAssetPath} from "../../engine/blueprints/blueprintValues";
import type {BlueprintProblemSeverity, BlueprintReplayNote} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog, BlueprintImport} from "./blueprintCatalog";
import {BEFORE_TRANSLATION_GROUP, GHOST, PREDICTED_SIMULATION_GROUP} from "./blueprintEngineNames";
import {pinEndOf, pinKey} from "./blueprintGraph";
import type {ResolvedNode} from "./blueprintGraph";
import {SYSTEM_SUFFIX} from "./blueprintModule";
import {settingPath} from "./blueprintNames";
import type {BlueprintFieldOwner, BlueprintNodeDefinition, BlueprintPass, FrameOnlySource, NodeSettings} from "./blueprintNodeDefinition";
import type {BlueprintPin} from "./blueprintPins";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";

export interface ChainedNode {
    readonly node: BlueprintNode;
    readonly definition: BlueprintNodeDefinition | undefined;
    readonly pins: readonly BlueprintPin[] | undefined;
}

export const PREDICTED_SETTING_SUBJECT = "settings.predicted";
const BEGIN_PASS: BlueprintPass = "begin";
const EXEC_PIN_TYPE = "exec";
const FRAME_ONLY_ADVICE: Readonly<Record<FrameOnlySource, string>> = {
    keys: "reads the keys pressed on this computer, which neither the server nor a replayed tick can see; a predicted graph reads the player's input with Action Input Held, Action Input Value or Action Input Axis",
    ui: "reacts to UI events on this computer, which neither the server nor a replayed tick can see; handle UI in a graph that is not predicted",
    contacts: "reacts to physics contacts, which the physics step reports once per frame and not once per predicted tick, so a replayed tick would see them again; handle contacts in a separate graph that is not predicted",
    casts: "reads physics, which is updated once per frame and not once per predicted tick, so a replayed tick sees the same result; cast in a separate graph that is not predicted",
    sharedValues: "changes a value the whole game shares, which is not set back when a tick is replayed, so a replayed tick would change it again; raise an event into a graph that is not predicted and change the value there",
    valueChanges: "compares a value with the one it saw a tick before, and a replayed tick would compare it with a later one; react to the change in a graph that is not predicted",
};
const FRAME_ONLY_SEVERITIES: Readonly<Record<FrameOnlySource, BlueprintProblemSeverity>> = {keys: "error", ui: "error", contacts: "error", casts: "warning", sharedValues: "error", valueChanges: "error"};

export function graphSystemGroupOf(settings: Pick<BlueprintSettings, "predicted">): BlueprintImport {
    return settings.predicted ? PREDICTED_SIMULATION_GROUP : BEFORE_TRANSLATION_GROUP;
}

function isPredictedGraphOf(owner: BlueprintFieldOwner, scope: BlueprintScope): boolean {
    if (owner.source === undefined) return scope.document.settings.predicted;
    return isPredictedGraphSystem(scope.catalog, `${owner.name}${SYSTEM_SUFFIX}`);
}

function isPredictedGraphSystem(catalog: BlueprintCatalog, systemName: string): boolean {
    const system = catalog.systems.get(systemName);
    return system?.blueprintPath !== undefined && system.groupOrUnknown === PREDICTED_SIMULATION_GROUP.name;
}

export function isSkippedWhileReplaying(definition: BlueprintNodeDefinition, settings: NodeSettings, scope: BlueprintScope): boolean {
    const sideEffect = definition.sideEffect;
    if (!scope.document.settings.predicted || sideEffect === undefined) return false;
    const receiver = sideEffect.receiverOf?.(settings);
    return receiver === undefined || !isPredictedGraphOf(receiver, scope);
}

function execSuccessorsOf(nodes: readonly ChainedNode[], links: readonly BlueprintLink[]): ReadonlyMap<string, readonly string[]> {
    const execOutputs = new Set(nodes.flatMap(({node, pins}) => (pins ?? []).filter(pin => pin.direction === "out" && pin.type === EXEC_PIN_TYPE).map(pin => pinKey(node.id, pin.name))));
    const successors = new Map<string, string[]>();
    for (const [from, to] of links.filter(([from]) => execOutputs.has(from))) {
        const fromId = pinEndOf(from).nodeId;
        successors.set(fromId, [...successors.get(fromId) ?? [], pinEndOf(to).nodeId]);
    }
    return successors;
}

function reachedFrom(starts: readonly string[], successors: ReadonlyMap<string, readonly string[]>): ReadonlySet<string> {
    const reached = new Set<string>(), pending = [...starts];
    for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
        if (reached.has(next)) continue;
        reached.add(next);
        pending.push(...successors.get(next) ?? []);
    }
    return reached;
}

export function nodesRunOnlyByBegin(nodes: readonly ChainedNode[], links: readonly BlueprintLink[]): ReadonlySet<string> {
    const successors = execSuccessorsOf(nodes, links);
    const events = nodes.filter(({definition}) => definition?.kind === "event");
    const isBegin = ({definition}: ChainedNode): boolean => definition?.kind === "event" && definition.pass === BEGIN_PASS;
    const idOf = ({node}: ChainedNode): string => node.id;
    const byBegin = reachedFrom(events.filter(isBegin).map(idOf), successors);
    const byOtherEvents = reachedFrom(events.filter(event => !isBegin(event)).map(idOf), successors);
    return new Set([...byBegin].filter(id => !byOtherEvents.has(id)));
}

export function replayNoteOf(definition: BlueprintNodeDefinition, settings: NodeSettings, scope: BlueprintScope, runsOnlyInBegin: boolean): BlueprintReplayNote | undefined {
    if (!scope.document.settings.predicted) return undefined;
    if (!runsOnlyInBegin && isSkippedWhileReplaying(definition, settings, scope)) return "skipped";
    return definition.ghostSpawn === undefined ? undefined : "spawnsGhost";
}

export function checkPredictedNode(resolved: ResolvedNode, scope: BlueprintScope, problems: BlueprintProblems, isLinked: (pin: string) => boolean): void {
    if (!scope.document.settings.predicted) return;
    const {node, definition} = resolved;
    const frameOnly = definition.frameOnly;
    if (frameOnly !== undefined) problems.nodeOfSeverity(FRAME_ONLY_SEVERITIES[frameOnly], node.id, PREDICTED_SETTING_SUBJECT, `${definition.title} ${FRAME_ONLY_ADVICE[frameOnly]}`);
    const pin = definition.ghostSpawn?.prefabPin;
    const path = pin === undefined ? undefined : node.values[pin];
    if (pin === undefined || isLinked(pin) || !isAssetPath(path)) return;
    const rootComponents = scope.catalog.prefabRootComponents?.(path);
    if (rootComponents === undefined || rootComponents.has(GHOST.name)) return;
    problems.node(node.id, settingPath(pin), `${path} has no ${GHOST.name} on its root entity, and a predicted graph spawns prefabs as ghosts; add a ${GHOST.name} to its root or spawn it from a graph that is not predicted`);
}
