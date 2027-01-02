import {BLUEPRINT_PIN_SEPARATOR} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintDocument, BlueprintLink, BlueprintNode, BlueprintParameter} from "../../engine/blueprints/blueprintDocument";
import {usageError} from "../cliArguments";
import {validNamesHint} from "./closeMatchHint";
import {jsonValueNode} from "./jsonValueTree";
import {jsonText, textNode} from "./textTree";
import type {Inspection, TextNode} from "./textTree";

export interface BlueprintGraphPart {
    readonly functionNameOrNone: string | undefined;
    readonly nodes: readonly BlueprintNode[];
    readonly links: readonly BlueprintLink[];
}

export interface AddressedNode {
    readonly graph: BlueprintGraphPart;
    readonly node: BlueprintNode;
}

const NAME_SEPARATOR = ", ";
const NO_ITEMS = 0;

export function blueprintGraphs(document: BlueprintDocument): BlueprintGraphPart[] {
    const {nodes, links, functions} = document;
    return [{functionNameOrNone: undefined, nodes, links}, ...functions.map(({name, nodes: functionNodes, links: functionLinks}) => ({functionNameOrNone: name, nodes: functionNodes, links: functionLinks}))];
}

export function nodeAddress({graph, node}: AddressedNode): string {
    return graph.functionNameOrNone === undefined ? node.id : `${graph.functionNameOrNone}${BLUEPRINT_PIN_SEPARATOR}${node.id}`;
}

export function addressedNodes(document: BlueprintDocument): AddressedNode[] {
    return blueprintGraphs(document).flatMap(graph => graph.nodes.map(node => ({graph, node})));
}

function nodeIdOfPin(pin: string): string {
    return pin.slice(0, pin.indexOf(BLUEPRINT_PIN_SEPARATOR));
}

function pinNameOf(pin: string): string {
    return pin.slice(pin.indexOf(BLUEPRINT_PIN_SEPARATOR) + 1);
}

function nodeText({id, type, values}: BlueprintNode): string {
    return Object.keys(values).length === NO_ITEMS ? `${id} ${type}` : `${id} ${type} ${jsonText(values)}`;
}

function nodeLine(node: BlueprintNode, links: readonly BlueprintLink[]): TextNode {
    const outgoing = links.filter(([from]) => nodeIdOfPin(from) === node.id).map(([from, to]) => `${pinNameOf(from)} -> ${to}`);
    return textNode(outgoing.length === NO_ITEMS ? nodeText(node) : `${nodeText(node)}: ${outgoing.join(NAME_SEPARATOR)}`);
}

function parametersText(parameters: readonly BlueprintParameter[]): string {
    return parameters.map(({name, type}) => `${name}: ${type}`).join(NAME_SEPARATOR);
}

function listText(label: string, names: readonly string[]): string[] {
    return names.length === NO_ITEMS ? [] : [`${label} ${names.join(NAME_SEPARATOR)}`];
}

function headerText({component, settings}: BlueprintDocument): string {
    const facts = [
        ...listText("requires", component.requires),
        ...(component.includeDisabled ? ["includes disabled"] : []),
        ...listText("after", settings.after),
        ...listText("before", settings.before),
        `roles ${settings.roles}`,
        ...(settings.predicted ? ["predicted"] : []),
    ];
    return `component ${component.name} [${component.category}]: ${facts.join("; ")}`;
}

export function inspectBlueprint(document: BlueprintDocument, projectPath: string): Inspection {
    const {component, settings, variables, nodes, links, functions} = document;
    const variableNodes = variables.length === NO_ITEMS ? [] : [textNode("variables", variables.map(({name, type, default: value}) => textNode(`${name}: ${type} = ${jsonText(value as never)}`)))];
    const withoutPlace = (part: readonly BlueprintNode[]) => part.map(({id, type, values}) => ({id, type, values}));
    return {
        json: {path: projectPath, component, settings, variables, nodes: withoutPlace(nodes), links, functions: functions.map(each => ({...each, nodes: withoutPlace(each.nodes)}))},
        nodes: [
            textNode(headerText(document)),
            ...variableNodes,
            ...nodes.map(node => nodeLine(node, links)),
            ...functions.map(({name, exported, inputs, outputs, nodes: functionNodes, links: functionLinks}) => textNode(
                `function ${name}(${parametersText(inputs)}) gives (${parametersText(outputs)})${exported ? " exported" : ""}`,
                functionNodes.map(node => nodeLine(node, functionLinks)),
            )),
        ],
    };
}

export function blueprintNodeAt(document: BlueprintDocument, address: string, projectPath: string): AddressedNode {
    const everyNode = addressedNodes(document);
    const found = everyNode.find(each => nodeAddress(each) === address);
    if (found !== undefined) return found;
    throw usageError(`${projectPath} has no node "${address}"${validNamesHint(address, everyNode.map(nodeAddress), `jsengine inspect blueprint ${projectPath}`)}`);
}

export function inspectBlueprintNode(document: BlueprintDocument, address: string, projectPath: string): Inspection {
    const {graph, node} = blueprintNodeAt(document, address, projectPath);
    const links = graph.links.filter(link => link.some(pin => nodeIdOfPin(pin) === node.id));
    return {
        json: {path: projectPath, node, links},
        nodes: [textNode(`${address} ${node.type}`, [
            ...Object.entries(node.values).map(([key, value]) => jsonValueNode(key, value)),
            ...links.map(([from, to]) => textNode(`${from} -> ${to}`)),
        ])],
    };
}
