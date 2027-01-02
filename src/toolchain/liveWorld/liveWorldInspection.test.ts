import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {createProjectSchemaRegistry} from "../../engine/project/projectSchemas";
import type {EditorEntityDetails, EditorEntitySummary, ListEntitiesResult} from "../../editor/editorProtocol";
import {EDITOR_SCHEMAS} from "../../editor/world/editorSchemas";
import type {TreeSelection} from "../projectData/sceneInspection";
import {textTreeLines} from "../projectData/textTree";
import {cliErrorOf} from "../testing/cliFailures";
import {liveEntityForest, liveEntityInspection, liveEntityNamed, liveEntityTree, modeText} from "./liveWorldInspection";
import type {LiveEntityNode} from "./liveWorldInspection";

const CAMERA = 1048576 as Entity;
const PLAYER = 1048577 as Entity;
const LEFT = 1048578 as Entity;
const RIGHT = 1048579 as Entity;
const HUD = 1048580 as Entity;
const ORPHAN = 1048581 as Entity;
const DESTROYED = 1048599 as Entity;
const MAIN_SCENE = 1;
const LEVEL_SCENE = 2;
const WHOLE_TREE: TreeSelection = {extent: "limited", textOrNone: undefined};
const FIRST = 0;
const SECOND = 1;

function summary(entity: Entity, name: string | null, parent: Entity | null, siblingIndex: number, componentTypeNames: readonly string[], sceneId: number = MAIN_SCENE): EditorEntitySummary {
    return {entity, recordId: null, name, enabled: true, parent, siblingIndex, prefabSourcePath: null, componentTypeNames, sceneId};
}

const ENTITIES: readonly EditorEntitySummary[] = [
    summary(CAMERA, "camera", null, FIRST, ["LocalPosition", "Camera", "Children"]),
    summary(RIGHT, "twin", PLAYER, SECOND, ["LocalPosition", "Parent"]),
    {...summary(PLAYER, "player", CAMERA, FIRST, ["LocalPosition", "Parent", "Children"]), prefabSourcePath: "prefabs/player.prefab.json"},
    {...summary(LEFT, "twin", PLAYER, FIRST, ["Parent"]), enabled: false},
    summary(HUD, null, null, SECOND, [], LEVEL_SCENE),
    summary(ORPHAN, "orphan", DESTROYED, FIRST, ["LocalPosition"]),
];

function listed(scenes: ListEntitiesResult["scenes"]): ListEntitiesResult {
    return {entities: ENTITIES, scenes, nextRecordIds: [], activeSceneId: MAIN_SCENE, editedSceneIds: []};
}

describe("live world entity tree", () => {
    test("children sit under their parent in sibling order; a parent the list lacks makes the entity a root", () => {
        const names = (nodes: readonly LiveEntityNode[]): unknown[] => nodes.map(node => [node.entity.entity, names(node.children)]);
        expect(names(liveEntityForest(ENTITIES))).toEqual([[CAMERA, [[PLAYER, [[LEFT, []], [RIGHT, []]]]]], [ORPHAN, []], [HUD, []]]);
    });

    test("text lines show the runtime id, name, prefab and components other than Parent and Children", () => {
        expect(textTreeLines(liveEntityTree(listed([{id: MAIN_SCENE, path: "scenes/main.scene.json"}]), WHOLE_TREE).nodes)).toEqual([
            `${CAMERA} camera: LocalPosition, Camera`,
            `  ${PLAYER} player (prefab prefabs/player.prefab.json): LocalPosition`,
            `    ${LEFT} twin [disabled]`,
            `    ${RIGHT} twin: LocalPosition`,
            `${ORPHAN} orphan: LocalPosition`,
            `${HUD}`,
        ]);
    });

    test("with more than one scene loaded, roots group under their scene and the active one is marked", () => {
        const lines = textTreeLines(liveEntityTree(listed([{id: MAIN_SCENE, path: "scenes/main.scene.json"}, {id: LEVEL_SCENE, path: null}]), WHOLE_TREE).nodes);
        expect(lines.filter(line => !line.startsWith("  "))).toEqual(["scene scenes/main.scene.json (active)", `scene #${LEVEL_SCENE}`]);
        expect(lines[lines.length - 1]).toBe(`  ${HUD}`);
    });

    test("the JSON tree keeps every component name and the record ids", () => {
        const json = liveEntityTree(listed([]), WHOLE_TREE).json as {entities: {id: number, components: string[], children: unknown[]}[]};
        expect(json.entities[FIRST].id).toBe(CAMERA);
        expect(json.entities[FIRST].components).toEqual(["LocalPosition", "Camera", "Children"]);
        expect(json.entities[FIRST].children.length).toBe(1);
    });
});

describe("live world entity addressing", () => {
    test("an entity is found by runtime id or by a unique name", () => {
        expect(liveEntityNamed(ENTITIES, String(PLAYER)).entity).toBe(PLAYER);
        expect(liveEntityNamed(ENTITIES, "camera").entity).toBe(CAMERA);
    });

    test("a shared name asks for an id, and an unknown one suggests close names", () => {
        expect(cliErrorOf(() => liveEntityNamed(ENTITIES, "twin")).message).toBe(`the world has 2 entities named "twin" (ids ${RIGHT}, ${LEFT}); give an id instead`);
        expect(cliErrorOf(() => liveEntityNamed(ENTITIES, "playr")).message).toBe(`the world has no entity named or numbered "playr"; did you mean player?`);
    });
});

describe("live world entity fields", () => {
    const registry = createProjectSchemaRegistry({hostSchemas: EDITOR_SCHEMAS});
    const details: EditorEntityDetails = {
        entity: PLAYER, recordId: 2, name: "player", enabled: true, parent: CAMERA, siblingIndex: FIRST, prefabSourcePath: null,
        components: [
            {typeName: "LocalPosition", inspectable: true, inferred: false, fields: {xyz: [0, 0, 0]}},
            {typeName: "Sprite", inspectable: true, inferred: false, fields: {image: null, tint: "#ff0000", opacity: 1}},
            {typeName: "LocalToWorld", inspectable: false, inferred: false, fields: {}},
        ],
    };

    test("only fields that differ from the schema defaults show, and components without fields are listed apart", () => {
        expect(textTreeLines(liveEntityInspection(registry, details, "changedFields", undefined).nodes)).toEqual([
            `${PLAYER} player`,
            "  Sprite",
            "    tint: \"#ff0000\"",
            "  defaults only: LocalPosition",
            "  not inspectable: LocalToWorld",
        ]);
    });

    test("--full shows every field, and naming a component shows that one alone", () => {
        expect(textTreeLines(liveEntityInspection(registry, details, "allFields", "LocalPosition").nodes)).toEqual([`${PLAYER} player`, "  LocalPosition", "    xyz: [0,0,0]"]);
    });

    test("a component the entity lacks is refused with close matches", () => {
        expect(cliErrorOf(() => liveEntityInspection(registry, details, "changedFields", "Sprit")).message).toBe(`${PLAYER} player has no Sprit; did you mean Sprite?`);
    });

    test("modes read as editing, playing or paused with the gameplay tick", () => {
        expect([modeText({mode: "edit", gameplayTicks: 0}), modeText({mode: "play", gameplayTicks: 3}), modeText({mode: "paused", gameplayTicks: 4})])
            .toEqual(["editing", "playing at gameplay tick 3", "paused at gameplay tick 4"]);
    });
});
