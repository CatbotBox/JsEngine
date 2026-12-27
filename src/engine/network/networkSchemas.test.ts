import {World} from "../core";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {SceneManager} from "../scene/sceneManager";
import {engineRegistry} from "../testing/engineRegistry";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {NetworkSchemas} from "./networkSchemas";
import {replicationRegistryOf} from "./networkSystems";

describe("the schemas a server and its players compare", () => {
    test("are every schema of the world, or the game's own where the host names them", () => {
        const world = new World({platform: new MemoryPlatform()}), everySchema = engineRegistry(), ownSchemas = new ComponentSchemaRegistry();
        expect(replicationRegistryOf(world)).toBeUndefined();
        new SceneManager(world, everySchema);
        expect(replicationRegistryOf(world)).toBe(everySchema);
        world.resources.insert(new NetworkSchemas(ownSchemas));
        expect(replicationRegistryOf(world)).toBe(ownSchemas);
    });
});
