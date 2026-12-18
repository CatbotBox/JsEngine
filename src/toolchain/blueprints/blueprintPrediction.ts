import type {BlueprintSettings} from "../../engine/blueprints/blueprintDocument";
import {isAssetPath} from "../../engine/blueprints/blueprintValues";
import type {BlueprintReplayNote} from "../../editor/project/blueprintReportApi";
import type {BlueprintCatalog, BlueprintImport} from "./blueprintCatalog";
import {BEFORE_TRANSLATION_GROUP, GHOST, PREDICTED_SIMULATION_GROUP} from "./blueprintEngineNames";
import type {ResolvedNode} from "./blueprintGraph";
import {settingPath} from "./blueprintInteropSetup";
import {SYSTEM_SUFFIX} from "./blueprintModule";
import type {BlueprintFieldOwner, BlueprintNodeDefinition, LocalInput, NodeSettings} from "./blueprintNodeDefinition";
import type {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintScope} from "./blueprintScope";

export const PREDICTED_SETTING_SUBJECT = "settings.predicted";
const LOCAL_INPUT_ADVICE: Readonly<Record<LocalInput, string>> = {
    keys: "reads the keys pressed on this computer, which neither the server nor a replayed tick can see; a predicted graph reads the player's input with Action Input Held, Action Input Value or Action Input Axis",
    ui: "reacts to UI events on this computer, which neither the server nor a replayed tick can see; handle UI in a graph that is not predicted",
};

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

export function replayNoteOf(definition: BlueprintNodeDefinition, settings: NodeSettings, scope: BlueprintScope): BlueprintReplayNote | undefined {
    if (!scope.document.settings.predicted) return undefined;
    if (isSkippedWhileReplaying(definition, settings, scope)) return "skipped";
    return definition.ghostSpawn === undefined ? undefined : "spawnsGhost";
}

export function checkPredictedNode(resolved: ResolvedNode, scope: BlueprintScope, problems: BlueprintProblems, isLinked: (pin: string) => boolean): void {
    if (!scope.document.settings.predicted) return;
    const {node, definition} = resolved;
    if (definition.localInput !== undefined) problems.node(node.id, PREDICTED_SETTING_SUBJECT, `${definition.title} ${LOCAL_INPUT_ADVICE[definition.localInput]}`);
    const pin = definition.ghostSpawn?.prefabPin;
    const path = pin === undefined ? undefined : node.values[pin];
    if (pin === undefined || isLinked(pin) || !isAssetPath(path)) return;
    const rootComponents = scope.catalog.prefabRootComponents?.(path);
    if (rootComponents === undefined || rootComponents.has(GHOST.name)) return;
    problems.node(node.id, settingPath(pin), `${path} has no ${GHOST.name} on its root entity, and a predicted graph spawns prefabs as ghosts; add a ${GHOST.name} to its root or spawn it from a graph that is not predicted`);
}
