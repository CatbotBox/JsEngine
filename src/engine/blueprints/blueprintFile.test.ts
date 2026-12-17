import {describe, expect, test} from "../testing/harness";
import {DEFAULT_COMPONENT_CATEGORY} from "../scene/fieldSchema";
import {DEFAULT_BLUEPRINT_ROLES} from "./blueprintDocument";
import type {BlueprintDocument} from "./blueprintDocument";
import {
    BLUEPRINT_FILE_FORMAT,
    BLUEPRINT_FILE_MIGRATIONS,
    BLUEPRINT_FILE_SUFFIX,
    BLUEPRINT_FILE_VERSION,
    blueprintFileJson,
    blueprintFileText,
    isBlueprintFile,
    migrateBlueprintJson,
    parseBlueprintFile,
} from "./blueprintFile";

const BLUEPRINT_PATH = "blueprints/mover.blueprint.json";
const LABEL = `Blueprint "${BLUEPRINT_PATH}"`;
const NEWER_VERSION = BLUEPRINT_FILE_VERSION + 1;
const OLDER_VERSION = BLUEPRINT_FILE_VERSION - 1;

const MOVER = {
    component: {name: "Mover", category: "Movers", requires: ["LocalPosition"], includeDisabled: true},
    variables: [{name: "speed", type: "number", default: 2}, {name: "offset", type: "vec3", default: [0, 1, 0]}],
    settings: {after: ["InputSystem"], before: [], roles: "Client", predicted: false},
    nodes: [
        {id: "n1", type: "input.actionStep", at: [40, 80], values: {action: "moveUp"}},
        {id: "n2", type: "field.add", at: [320, 80], values: {field: "LocalPosition.xyz", value: [0, -1, 0]}},
    ],
    links: [["n1.then", "n2.in"]],
    functions: [],
};

const SCALED = {
    name: "scaled",
    exported: true,
    inputs: [{name: "amount", type: "number"}],
    outputs: [{name: "result", type: "number"}],
    nodes: [
        {id: "entry", type: "function.entry", at: [0, 0], values: {}},
        {id: "double", type: "math.multiply", at: [200, 0], values: {b: 2}},
        {id: "done", type: "function.return", at: [400, 0], values: {}},
    ],
    links: [["entry.then", "done.in"], ["entry.amount", "double.a"], ["double.result", "done.result"]],
};

function blueprintText(fields: object): string {
    return JSON.stringify({format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION, ...fields});
}

function failure(fields: object): () => BlueprintDocument {
    return () => parseBlueprintFile(blueprintText(fields), BLUEPRINT_PATH);
}

describe("blueprint files", () => {
    test("a jsengine-blueprint document gives its component, variables, settings, nodes and links", () => {
        const document = parseBlueprintFile(blueprintText(MOVER), BLUEPRINT_PATH);
        expect(document.component).toEqual(MOVER.component);
        expect(document.variables).toEqual(MOVER.variables);
        expect(document.settings).toEqual(MOVER.settings);
        expect(document.nodes).toEqual(MOVER.nodes);
        expect(document.links).toEqual(MOVER.links);
        expect(document.functions).toEqual([]);
    });

    test("left-out keys take their defaults", () => {
        const document = parseBlueprintFile(blueprintText({component: {name: "Idle"}, variables: [{name: "count", type: "integer"}], nodes: [{id: "n1", type: "event.tick"}]}));
        expect(document.component).toEqual({name: "Idle", category: DEFAULT_COMPONENT_CATEGORY, requires: [], includeDisabled: false});
        expect(document.variables).toEqual([{name: "count", type: "integer", default: 0}]);
        expect(document.settings).toEqual({after: [], before: [], roles: DEFAULT_BLUEPRINT_ROLES, predicted: false});
        expect(document.nodes).toEqual([{id: "n1", type: "event.tick", at: [0, 0], values: {}}]);
        expect([document.links, document.functions]).toEqual([[], []]);
    });

    test("a blueprint written as a file reads back to the same document, in the same text every time", () => {
        const document = parseBlueprintFile(blueprintText(MOVER), BLUEPRINT_PATH);
        const text = blueprintFileText(document);
        expect(text.endsWith("\n")).toBe(true);
        expect(JSON.parse(text)).toEqual({format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION, ...MOVER});
        expect(parseBlueprintFile(text, BLUEPRINT_PATH)).toEqual(document);
        expect(blueprintFileText(parseBlueprintFile(text, BLUEPRINT_PATH))).toBe(text);
        expect(Object.keys(blueprintFileJson(document))).toEqual(["format", "version", "component", "variables", "settings", "nodes", "links", "functions"]);
    });

    test("entity and asset variables default to null, take a path for assets, and read back from a file", () => {
        const variables = [
            {name: "target", type: "entity"},
            {name: "shot", type: "prefab", default: "prefabs/shot.prefab.json"},
            {name: "hit", type: "audioClip", default: null},
            {name: "fade", type: "easeCurve"},
        ];
        const document = parseBlueprintFile(blueprintText({...MOVER, variables}), BLUEPRINT_PATH);
        expect(document.variables).toEqual([
            {name: "target", type: "entity", default: null},
            {name: "shot", type: "prefab", default: "prefabs/shot.prefab.json"},
            {name: "hit", type: "audioClip", default: null},
            {name: "fade", type: "easeCurve", default: null},
        ]);
        expect(parseBlueprintFile(blueprintFileText(document), BLUEPRINT_PATH)).toEqual(document);
    });

    test("a blueprint file puts each list of plain values, such as a node position or a link, on one line", () => {
        const document = parseBlueprintFile(blueprintText(MOVER), BLUEPRINT_PATH);
        expect(blueprintFileText(document)).toBe([
            "{",
            `  "format": "${BLUEPRINT_FILE_FORMAT}",`,
            `  "version": ${BLUEPRINT_FILE_VERSION},`,
            "  \"component\": {",
            "    \"name\": \"Mover\",",
            "    \"category\": \"Movers\",",
            "    \"requires\": [\"LocalPosition\"],",
            "    \"includeDisabled\": true",
            "  },",
            "  \"variables\": [",
            "    {",
            "      \"name\": \"speed\",",
            "      \"type\": \"number\",",
            "      \"default\": 2",
            "    },",
            "    {",
            "      \"name\": \"offset\",",
            "      \"type\": \"vec3\",",
            "      \"default\": [0, 1, 0]",
            "    }",
            "  ],",
            "  \"settings\": {",
            "    \"after\": [\"InputSystem\"],",
            "    \"before\": [],",
            "    \"roles\": \"Client\",",
            "    \"predicted\": false",
            "  },",
            "  \"nodes\": [",
            "    {",
            "      \"id\": \"n1\",",
            "      \"type\": \"input.actionStep\",",
            "      \"at\": [40, 80],",
            "      \"values\": {",
            "        \"action\": \"moveUp\"",
            "      }",
            "    },",
            "    {",
            "      \"id\": \"n2\",",
            "      \"type\": \"field.add\",",
            "      \"at\": [320, 80],",
            "      \"values\": {",
            "        \"field\": \"LocalPosition.xyz\",",
            "        \"value\": [0, -1, 0]",
            "      }",
            "    }",
            "  ],",
            "  \"links\": [",
            "    [\"n1.then\", \"n2.in\"]",
            "  ],",
            "  \"functions\": []",
            "}",
            "",
        ].join("\n"));
        expect(blueprintFileText({...document, nodes: [{...document.nodes[0], values: {}}]}).includes(`"values": {}`)).toBe(true);
    });

    test("isBlueprintFile matches the suffix in any case", () => {
        expect([isBlueprintFile(BLUEPRINT_PATH), isBlueprintFile("blueprints/MOVER.BLUEPRINT.JSON"), isBlueprintFile("blueprints/mover.json"), isBlueprintFile("mover.curve.json")])
            .toEqual([true, true, false, false]);
        expect(BLUEPRINT_FILE_SUFFIX).toBe(".blueprint.json");
    });

    test("the current version migrates to itself, and versions outside the migration chain throw naming the file", () => {
        expect(BLUEPRINT_FILE_MIGRATIONS).toEqual({currentVersion: BLUEPRINT_FILE_VERSION, steps: []});
        const json = {format: BLUEPRINT_FILE_FORMAT, version: BLUEPRINT_FILE_VERSION, ...MOVER};
        expect(migrateBlueprintJson(json, BLUEPRINT_PATH)).toEqual(json);
        expect(() => migrateBlueprintJson({...json, version: NEWER_VERSION}, BLUEPRINT_PATH))
            .toThrow(`${LABEL}: version ${NEWER_VERSION} is newer than the supported version ${BLUEPRINT_FILE_VERSION}`);
        expect(() => migrateBlueprintJson({...json, version: OLDER_VERSION}, BLUEPRINT_PATH))
            .toThrow(`${LABEL}: version ${OLDER_VERSION} is older than the oldest version this engine migrates (${BLUEPRINT_FILE_VERSION})`);
    });

    test("a malformed document throws naming the file and the key at fault", () => {
        const parse = (source: unknown) => () => parseBlueprintFile(source, BLUEPRINT_PATH);
        expect(parse("{")).toThrow(`${LABEL} is not valid JSON`);
        expect(parse("[]")).toThrow(`${LABEL}: the document must be an object, got []`);
        expect(parse(JSON.stringify({format: "jsengine-ease-curve", version: 1}))).toThrow(`${LABEL}: format must be "${BLUEPRINT_FILE_FORMAT}", got "jsengine-ease-curve"`);
        expect(parse(JSON.stringify({format: BLUEPRINT_FILE_FORMAT, version: "1"}))).toThrow(`${LABEL}: version must be a whole number, got "1"`);
        expect(failure({})).toThrow(`${LABEL}: component must be an object, got nothing`);
        expect(failure({component: {name: ""}})).toThrow(`${LABEL}: component.name must be a non-empty string, got ""`);
        expect(failure({component: {name: "Mover", requires: "LocalPosition"}})).toThrow(`${LABEL}: component.requires must be a list of names, got "LocalPosition"`);
        expect(failure({component: {name: "Mover", includeDisabled: 1}})).toThrow(`${LABEL}: component.includeDisabled must be true or false, got 1`);
        expect(failure({...MOVER, variables: [{name: "speed", type: "float"}]}))
            .toThrow(`${LABEL}: variables[0].type must be one of number, integer, boolean, string, vec2, vec3, entity, prefab, audioClip, easeCurve, got "float"`);
        expect(failure({...MOVER, variables: [{name: "target", type: "entity", default: 3}]})).toThrow(`${LABEL}: variables[0].default must be null; each instance names its entity, got 3`);
        expect(failure({...MOVER, variables: [{name: "shot", type: "prefab", default: ""}]})).toThrow(`${LABEL}: variables[0].default must be a prefab file path relative to the project, or null, got ""`);
        expect(failure({...MOVER, variables: [{name: "offset", type: "vec2", default: [1, 2, 3]}]})).toThrow(`${LABEL}: variables[0].default must be [x, y] as finite numbers, got [1,2,3]`);
        expect(failure({...MOVER, variables: [{name: "count", type: "integer", default: 1.5}]})).toThrow(`${LABEL}: variables[0].default must be a whole number, got 1.5`);
        expect(failure({...MOVER, variables: [MOVER.variables[0], MOVER.variables[0]]})).toThrow(`${LABEL}: variables[1].name must be a variable name no other variable uses, got "speed"`);
        expect(failure({...MOVER, settings: {roles: "Everyone"}})).toThrow(`${LABEL}: settings.roles must be one of Client, Server, ClientAndServer, got "Everyone"`);
        expect(failure({...MOVER, nodes: [MOVER.nodes[0], MOVER.nodes[0]]})).toThrow(`${LABEL}: nodes[1].id must be a node id no other node uses, got "n1"`);
        expect(failure({...MOVER, nodes: [{id: "n.1", type: "event.tick"}]})).toThrow(`${LABEL}: nodes[0].id must be a node id without ".", got "n.1"`);
        expect(failure({...MOVER, nodes: [{id: "n1", type: "event.tick", at: [1]}]})).toThrow(`${LABEL}: nodes[0].at must be [x, y] as finite numbers, got [1]`);
        expect(failure({...MOVER, nodes: [{id: "n1", type: "event.tick", values: []}]})).toThrow(`${LABEL}: nodes[0].values must be an object, got []`);
        expect(failure({...MOVER, links: [["n1.then", "n2"]]})).toThrow(`${LABEL}: links[0] must be ["from.pin", "to.pin"], each naming a node id and one of its pins, got ["n1.then","n2"]`);
        expect(failure({...MOVER, functions: {}})).toThrow(`${LABEL}: functions must be a list of objects, got {}`);
    });

    test("a graph function gives its name, whether it is exported, its inputs, outputs, nodes and links, and reads back from a file", () => {
        const document = parseBlueprintFile(blueprintText({...MOVER, functions: [SCALED]}), BLUEPRINT_PATH);
        expect(document.functions).toEqual([SCALED]);
        const text = blueprintFileText(document);
        expect(JSON.parse(text).functions).toEqual([SCALED]);
        expect(parseBlueprintFile(text, BLUEPRINT_PATH)).toEqual(document);
    });

    test("a graph function's left-out keys take their defaults", () => {
        const document = parseBlueprintFile(blueprintText({...MOVER, functions: [{name: "idle"}]}), BLUEPRINT_PATH);
        expect(document.functions).toEqual([{name: "idle", exported: false, inputs: [], outputs: [], nodes: [], links: []}]);
    });

    test("a malformed graph function throws naming the key at fault, and node ids are unique across the graph and its functions", () => {
        const withFunctions = (functions: readonly object[]) => failure({...MOVER, functions});
        expect(withFunctions([{exported: true}])).toThrow(`${LABEL}: functions[0].name must be a non-empty string, got nothing`);
        expect(withFunctions([SCALED, SCALED])).toThrow(`${LABEL}: functions[1].name must be a function name no other function uses, got "scaled"`);
        expect(withFunctions([{name: "f", inputs: [{name: "a", type: "float"}]}])).toThrow(`${LABEL}: functions[0].inputs[0].type must be one of`);
        expect(withFunctions([{name: "f", inputs: [{name: "a", type: "number"}, {name: "a", type: "integer"}]}]))
            .toThrow(`${LABEL}: functions[0].inputs[1].name must be an input name no other input uses, got "a"`);
        expect(withFunctions([{name: "f", outputs: [{name: "", type: "number"}]}])).toThrow(`${LABEL}: functions[0].outputs[0].name must be a non-empty string, got ""`);
        expect(withFunctions([{name: "f", exported: "yes"}])).toThrow(`${LABEL}: functions[0].exported must be true or false, got "yes"`);
        expect(withFunctions([{name: "f", nodes: [{id: "n1", type: "function.entry"}]}])).toThrow(`${LABEL}: functions[0].nodes[0].id must be a node id no other node uses, got "n1"`);
        expect(withFunctions([{name: "f", links: [["entry.then"]]}])).toThrow(`${LABEL}: functions[0].links[0] must be ["from.pin", "to.pin"]`);
    });
});
