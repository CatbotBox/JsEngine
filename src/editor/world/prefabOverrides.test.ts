import {describe, expect, test} from "../../engine/testing/harness";
import {Component, NULL_ENTITY} from "../../engine/core";
import type {Entity} from "../../engine/core";
import {componentSchema, ComponentSchemaRegistry, registerEngineComponentSchemas, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, structFields} from "../../engine/scene";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "../../engine/scene";
import {diffPrefabOverrides} from "./prefabOverrides";
import {documentTree} from "./prefabDocumentTree";

const TENTH = 0.1;
const PREFAB_PATH = "enemy.prefab.json";

class Aim extends Component {
    public static readonly schema = componentSchema(Aim, "Aim").entity("target").build();
    public target: Entity = NULL_ENTITY;
}

class Link {
    public to: Entity = NULL_ENTITY;
    public weight = 1;
}

class Patrol extends Component {
    public static readonly schema = componentSchema(Patrol, "Patrol")
        .list("stops", {kind: "entity", nullable: true})
        .struct("link", structFields<Link>().entity("to").number("weight").build(), {typeName: "Link", create: () => new Link()})
        .build();

    public stops: Entity[] = [];
    public link = new Link();
}

function document(entities: SceneEntityRecord[]): SceneDocument {
    return {format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities};
}

function prefab(): SceneDocument {
    return document([
        {id: 1, name: "Enemy", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}, Camera: {nearPlaneDistance: TENTH, farPlaneDistance: 100}}},
        {id: 2, name: "Gun", enabled: true, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: 1}}},
        {id: 3, name: "Shield", enabled: true, components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: 1}}},
        {id: 4, name: "Barrel", enabled: true, components: {LocalScale: {xyz: [1, 1, 1]}, Parent: {entity: 2}}},
    ]);
}

type PrefabIdByEntityId = Readonly<Record<number, number>>;

const SAME_IDS: PrefabIdByEntityId = {1: 1, 2: 2, 3: 3, 4: 4};

function listed(prefabIds: PrefabIdByEntityId, removedIds: readonly number[] = [], overrides: string[] = []): SceneFieldValues {
    const present = Object.entries(prefabIds).map(([entity, id]) => ({entity: Number(entity), id}));
    return {sourcePath: PREFAB_PATH, overrides, entities: [...present, ...removedIds.map(id => ({entity: null, id}))]};
}

function edited(edit: (entities: SceneEntityRecord[]) => void): SceneDocument {
    const copy = JSON.parse(JSON.stringify(prefab())) as SceneDocument;
    copy.entities[0].components.PrefabInstance = listed(SAME_IDS);
    edit(copy.entities);
    return copy;
}

function overridesIn(instance: SceneDocument, source: SceneDocument = prefab()): string[] {
    return diffPrefabOverrides(source, instance, registry());
}

function registry(): ComponentSchemaRegistry {
    const result = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(result);
    result.registerComponentClass(Aim);
    result.registerComponentClass(Patrol);
    return result;
}

describe("diffPrefabOverrides", () => {
    test("an instance equal to its prefab has no overrides, whatever its root name, position, rotation and parent", () => {
        const instance = edited(entities => {
            entities[0].name = "Enemy (2)";
            entities[0].components.LocalPosition = {xyz: [9, 9, 9]};
            entities[0].components.LocalRotation = {xyzw: [0, 0, 1, 0]};
            entities[0].components.Parent = {entity: null};
        });
        expect(overridesIn(instance)).toEqual([]);
    });

    test("changed fields are listed by prefab id, type and key; float32 rounding is not a change", () => {
        const instance = edited(entities => {
            entities[1].components.LocalPosition = {xyz: [5, 0, 0]};
            entities[3].components.LocalScale = {xyz: [2, 1, 1]};
            entities[0].components.Camera = {nearPlaneDistance: Math.fround(TENTH), farPlaneDistance: 50};
        });
        expect(overridesIn(instance)).toEqual(["/Camera.farPlaneDistance", "2/LocalPosition.xyz", "4/LocalScale.xyz"]);
    });

    test("added and removed components, names, enabled states and children added under any entity are listed", () => {
        const instance = edited(entities => {
            entities[1].name = "Big Gun";
            entities[0].enabled = false;
            delete entities[2].components.LocalPosition;
            entities[3].components.FieldOfView = {radians: 1};
            entities.push({id: 5, name: "Scope", enabled: true, components: {Parent: {entity: 1}}});
            entities.push({id: 6, name: "Muzzle", enabled: true, components: {Parent: {entity: 4}}});
        });
        expect(overridesIn(instance)).toEqual(["/@enabled", "/@added", "2/@name", "4/FieldOfView", "4/@added", "3/LocalPosition"]);
    });

    test("a listed entity that is gone was removed here; one that was never listed is only missing", () => {
        const withoutShield = (list: SceneFieldValues) => edited(entities => {
            entities.splice(2, 1);
            entities[0].components.PrefabInstance = list;
        });
        expect(overridesIn(withoutShield(listed({1: 1, 2: 2, 4: 4}, [3])))).toEqual(["3/@removed"]);
        expect(overridesIn(withoutShield(listed({1: 1, 2: 2, 4: 4})))).toEqual([]);
    });

    test("a child under another parent overrides only its Parent; a different order of the children is no override", () => {
        const moved = edited(entities => {
            entities[3].components.Parent = {entity: 3};
        });
        expect(overridesIn(moved)).toEqual(["4/Parent.entity"]);
        const swapped = edited(entities => {
            entities[1].siblingIndex = 1;
            entities[2].siblingIndex = 0;
        });
        expect(documentTree(swapped).childrenOf(0)).toEqual([2, 1]);
        expect(overridesIn(swapped)).toEqual([]);
    });

    test("overrides of an entity the prefab no longer has stay recorded", () => {
        const instance = edited(entities => {
            entities[0].components.PrefabInstance = listed(SAME_IDS, [], ["2/LocalPosition.xyz", "4/LocalScale.xyz"]);
        });
        const withoutBarrel = document(prefab().entities.slice(0, 3));
        expect(overridesIn(instance, withoutBarrel)).toEqual(["4/LocalScale.xyz"]);
    });

    test("entity fields compare the prefab entities they point at, not their scene ids", () => {
        const aimed = prefab();
        aimed.entities[0].components.Aim = {target: 3};
        const placed = document([
            {id: 11, name: "Enemy", enabled: true, components: {
                LocalPosition: {xyz: [0, 0, 0]},
                Camera: {nearPlaneDistance: TENTH, farPlaneDistance: 100},
                Aim: {target: 12},
                PrefabInstance: listed({11: 1, 12: 3, 13: 2, 14: 4}),
            }},
            {id: 12, name: "Shield", enabled: true, siblingIndex: 1, components: {LocalPosition: {xyz: [0, 1, 0]}, Parent: {entity: 11}}},
            {id: 13, name: "Gun", enabled: true, siblingIndex: 0, components: {LocalPosition: {xyz: [1, 0, 0]}, Parent: {entity: 11}}},
            {id: 14, name: "Barrel", enabled: true, components: {LocalScale: {xyz: [1, 1, 1]}, Parent: {entity: 13}}},
        ]);
        expect(overridesIn(placed, aimed)).toEqual([]);
        placed.entities[0].components.Aim = {target: 13};
        expect(overridesIn(placed, aimed)).toEqual(["/Aim.target"]);
    });

    test("entity references nested in lists and structs compare the entities they point at", () => {
        const patrolling = prefab();
        patrolling.entities[0].components.Patrol = {stops: [2, null, 3], link: {to: 4, weight: 2}};
        const placed = (patrol: SceneFieldValues) => edited(entities => {
            entities[1].id = 12;
            entities[3].components.Parent = {entity: 12};
            entities[0].components.PrefabInstance = listed({1: 1, 12: 2, 3: 3, 4: 4});
            entities[0].components.Patrol = patrol;
        });
        expect(overridesIn(placed({stops: [12, null, 3], link: {to: 4, weight: 2}}), patrolling)).toEqual([]);
        expect(overridesIn(placed({stops: [3, null, 12], link: {to: 1, weight: 2}}), patrolling)).toEqual(["/Patrol.stops", "/Patrol.link"]);
    });
});
