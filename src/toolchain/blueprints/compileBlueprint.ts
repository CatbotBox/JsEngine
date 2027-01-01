import type {BlueprintDocument, BlueprintVariable} from "../../engine/blueprints/blueprintDocument";
import {isBlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import {generatedFileHeader} from "../generate/generatedHeader";
import {generatedText} from "../generate/generatedModule";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {FunctionEmitter} from "./blueprintFunctionBody";
import {FunctionChecks} from "./blueprintFunctionChecks";
import {resolveBlueprintGraph} from "./blueprintGraph";
import type {BlueprintGraph} from "./blueprintGraph";
import type {FunctionBody} from "./blueprintGraphBodies";
import {BlueprintLines, nodeMapOf, plainLines} from "./blueprintLines";
import type {BlueprintLineRange, SourceLine} from "./blueprintLines";
import {BlueprintModule, STARTED_TAG_SUFFIX, SYSTEM_SUFFIX} from "./blueprintModule";
import {isIdentifier} from "./blueprintNames";
import {graphSystemGroupOf} from "./blueprintPrediction";
import {BlueprintProblems} from "./blueprintProblems";
import type {BlueprintProblem} from "./blueprintProblems";
import {BlueprintScope, RESERVED_VARIABLE_NAMES} from "./blueprintScope";
import {SystemEmitter, systemDeclaring} from "./blueprintSystem";
import {BlueprintTraceLines} from "./blueprintTraceLines";

export const BLUEPRINTS_GENERATOR_NAME = "blueprints";
export const BLUEPRINTS_GENERATOR_VERSION = 1;
export const BLUEPRINTS_GENERATED_HEADER = generatedFileHeader(BLUEPRINTS_GENERATOR_NAME, BLUEPRINTS_GENERATOR_VERSION);

export interface CompiledBlueprint {
    readonly source: string;
    readonly nodeMap: readonly BlueprintLineRange[];
    readonly problems: readonly BlueprintProblem[];
}

type OrderSetting = "after" | "before";

interface FunctionGraph {
    readonly body: FunctionBody;
    readonly graph: BlueprintGraph;
}

const COMPONENT_NAME_PATTERN = /^[A-Z][A-Za-z0-9_]*$/;
const ORDER_SETTINGS: readonly OrderSetting[] = ["after", "before"];
const NO_SOURCE = "";
const NO_PATHS: ReadonlySet<string> = new Set<string>();

class GraphChecks {
    private readonly document: BlueprintDocument;
    private readonly catalog: BlueprintCatalog;

    public constructor(private readonly scope: BlueprintScope, private readonly problems: BlueprintProblems) {
        this.document = scope.document;
        this.catalog = scope.catalog;
    }

    public check(): void {
        this.checkComponentName();
        this.checkRequires();
        this.checkVariables();
        this.checkSettings();
        new FunctionChecks(this.scope, this.problems).check();
    }

    private checkComponentName(): void {
        const name = this.document.component.name;
        if (!COMPONENT_NAME_PATTERN.test(name)) {
            this.problems.graph("component.name", `${name} must start with a capital letter and hold only letters, digits and underscores`);
            return;
        }
        for (const typeName of [name, `${name}${STARTED_TAG_SUFFIX}`]) {
            const existing = this.catalog.types.get(typeName);
            if (existing === undefined || existing.blueprintPath === this.scope.path) continue;
            const owner = existing.blueprintPath === undefined ? `an existing ${existing.role}` : `the component of ${existing.blueprintPath}`;
            this.problems.graph("component.name", `the graph would declare ${typeName}, which is already the name of ${owner}`);
        }
        const systemName = `${name}${SYSTEM_SUFFIX}`;
        const existingSystem = this.catalog.systems.get(systemName);
        if (existingSystem !== undefined && existingSystem.blueprintPath !== this.scope.path) {
            this.problems.graph("component.name", `the graph would declare ${systemName}, which is already the name of a system`);
        }
    }

    private checkRequires(): void {
        const {name, requires} = this.document.component;
        requires.forEach((required, index) => {
            const subject = `component.requires[${index}]`;
            const type = this.catalog.types.get(required);
            if (required === name) this.problems.graph(subject, `${required} is the graph's own component`);
            else if (requires.indexOf(required) !== index) this.problems.graph(subject, `${required} is already required`);
            else if (type === undefined) this.problems.graph(subject, `no component is named ${required}${closeMatchHint(required, this.componentNames())}`);
            else if (type.role !== "component") this.problems.graph(subject, `${required} is a resource; only components can be required`);
        });
    }

    private componentNames(): string[] {
        return [...this.catalog.types.values()].filter(type => type.role === "component").map(type => type.name);
    }

    private checkVariables(): void {
        this.document.variables.forEach((variable, index) => {
            const subject = `variables[${index}].name`;
            if (!isIdentifier(variable.name)) this.problems.graph(subject, `${variable.name} must be an identifier: letters, digits, _ and $, not starting with a digit`);
            else if (RESERVED_VARIABLE_NAMES.has(variable.name)) this.problems.graph(subject, `${variable.name} is a member every component has`);
            this.checkDefaultAsset(variable, `variables[${index}].default`);
        });
    }

    private checkDefaultAsset({type, default: path}: BlueprintVariable, subject: string): void {
        if (!isBlueprintAssetType(type) || typeof path !== "string") return;
        const known = this.catalog.assets.get(type) ?? NO_PATHS;
        if (!known.has(path)) this.problems.graph(subject, `no ${type} file is named ${path}${closeMatchHint(path, known)}`);
    }

    private checkSettings(): void {
        const {settings, component} = this.document;
        const ownSystem = `${component.name}${SYSTEM_SUFFIX}`;
        const group = graphSystemGroupOf(settings).name;
        for (const setting of ORDER_SETTINGS) {
            settings[setting].forEach((systemName, index) => {
                const subject = `settings.${setting}[${index}]`;
                const system = this.catalog.systems.get(systemName);
                if (systemName === ownSystem) this.problems.graph(subject, `${systemName} is the graph's own system`);
                else if (system === undefined) this.problems.graph(subject, `no system is named ${systemName}${closeMatchHint(systemName, this.catalog.systems.keys())}`);
                else if (system.groupOrUnknown !== undefined && system.groupOrUnknown !== group) {
                    this.problems.graph(subject, `${systemName} runs in ${system.groupOrUnknown}, but the graph's system runs in ${group}; order settings can only name systems in the same group`);
                }
            });
        }
    }
}

function moduleLines(scope: BlueprintScope, graph: BlueprintGraph, functionGraphs: readonly FunctionGraph[], problems: BlueprintProblems): SourceLine[] {
    const module = new BlueprintModule(scope);
    const trace = new BlueprintTraceLines(module);
    const systemEmitter = new SystemEmitter(module, scope, graph, problems, trace), system = systemEmitter.emit();
    const functionEmitters = functionGraphs.map(each => ({name: each.body.graphFunction.name, emitter: new FunctionEmitter(module, scope, each.graph, problems, trace, each.body.graphFunction)}));
    const functions = functionEmitters.map(({emitter}) => emitter.emit());
    const resources = systemEmitter.resourceUses.withCalled(new Map(functionEmitters.map(({name, emitter}) => [name, emitter.resourceUses])));
    const body = new BlueprintLines();
    body.append(plainLines(module.componentLines()));
    if (system?.startedTag === true) body.append(plainLines(["", ...module.tagLines()]));
    const traced = system !== undefined || functions.length > 0;
    const constants = [...module.constantLines(), ...(system?.constants ?? []), ...(traced ? [trace.declaration()] : [])];
    if (constants.length > 0) body.append(plainLines(["", ...constants]));
    if (system !== undefined && system.rowTypes.length > 0) body.append(plainLines(["", ...system.rowTypes]));
    for (const block of [...module.eventQueueBlocks(), ...module.functionBlocks()]) body.append(plainLines(["", ...block]));
    for (const lines of functions) body.append([{text: ""}, ...lines]);
    if (system !== undefined) body.append([{text: ""}, ...(resources.namesAny ? systemDeclaring(system.system, system.createPlace, resources.declaration()) : system.system)]);
    return [...plainLines([BLUEPRINTS_GENERATED_HEADER, ...module.importLines(), ""]), ...body.lines];
}

export function compileBlueprint(document: BlueprintDocument, catalog: BlueprintCatalog, path: string): CompiledBlueprint {
    const problems = new BlueprintProblems(path);
    const scope = new BlueprintScope(document, catalog, path);
    new GraphChecks(scope, problems).check();
    const graph = resolveBlueprintGraph(scope, problems, scope.eventGraph);
    const functionGraphs = scope.functionBodies.map(body => ({body, graph: resolveBlueprintGraph(scope, problems, body)}));
    if (problems.anyErrors) return {source: NO_SOURCE, nodeMap: [], problems: problems.list};
    const lines = moduleLines(scope, graph, functionGraphs, problems);
    if (problems.anyErrors) return {source: NO_SOURCE, nodeMap: [], problems: problems.list};
    return {source: generatedText(lines.map(line => line.text)), nodeMap: nodeMapOf(lines), problems: problems.list};
}
