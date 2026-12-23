import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {sceneOf} from "../testing/sceneDocuments";
import {Component, Resource, World} from "../core";
import {Vec, Vec2, Vec3, Vec4} from "../math/types/vec";
import {componentSchema, resourceSchema} from "./componentSchemaBuilder";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {deserializeInto} from "./sceneDeserialization";
import {applySceneInPlace} from "./sceneInPlaceApply";
import {serializeWorld} from "./sceneSerialization";

class Anchor extends Component {
    public static readonly schema = componentSchema(Anchor, "Anchor").vec3("position").vec2("flat").rotation("turn").build();
    public readonly position = Vec3.alloc();
    public readonly flat = Vec2.alloc();
    public readonly turn = Vec4.alloc(0, 0, 0, 1);
    public readonly allocated = [this.position, this.flat, this.turn];
}

class Spawn extends Resource {
    public static readonly schema = resourceSchema(Spawn, "Spawn").vec3("point").build();
    public readonly point = Vec3.alloc();
    public readonly allocated = this.point;
}

function expectSaved(anchor: Anchor, spawn: Spawn): void {
    expect([anchor.position, anchor.flat, anchor.turn].map(vector => Vec.toArray(vector))).toEqual([[1, 2, 3], [7, 0], [0, 0, 1, 0]]);
    expect([anchor.position, anchor.flat, anchor.turn].map((vector, i) => vector === anchor.allocated[i])).toEqual([true, true, true]);
    expect([Vec.toArray(spawn.point), spawn.point === spawn.allocated]).toEqual([[4, 5, 6], true]);
}

describe("read-only vector fields", () => {
    test("a load and an in-place restore write into the arrays the constructors allocated", () => {
        const schemas = new ComponentSchemaRegistry();
        schemas.register(Anchor.schema);
        schemas.registerResource(Spawn.schema);
        const world = new World({platform: new MemoryPlatform()});
        const spawn = world.resources.insert(new Spawn());
        const document = {...sceneOf({components: {Anchor: {position: [1, 2, 3], flat: [7, 0], turn: [0, 0, 1, 0]}}}), resources: {Spawn: {point: [4, 5, 6]}}};
        const {entities} = deserializeInto(world, schemas, document);
        const anchor = world.entityManager.getComponent<Anchor>(entities[0], Anchor)!;
        expectSaved(anchor, spawn);

        const snapshot = serializeWorld(world, schemas);
        Vec.set3(anchor.position, 9, 9, 9);
        Vec.set3(spawn.point, 0, 0, 0);
        Vec.copy(anchor.turn, Vec4.alloc(0, 0, 0, 1));
        applySceneInPlace(world, schemas, snapshot);
        expectSaved(anchor, spawn);
    });
});
