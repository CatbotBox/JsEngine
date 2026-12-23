import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {createSystems} from "./createSystems";
import {NetworkRoles, rolesOverlap} from "./networkRoles";

const created: string[] = [];

abstract class NamedSystem extends System {
    protected override onCreate(): void {
        created.push(this.constructor.name);
    }

    public onUpdate(): void {
    }
}

class LateSystem extends NamedSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [EarlySystem];
    }
}

class EarlySystem extends NamedSystem {
    protected override onCreate(): void {
        super.onCreate();
        this.world.getOrCreateSystem(HelperSystem);
    }
}

class HelperSystem extends NamedSystem {
}

class GameGroup extends SystemGroup {
}

class GroupedSystem extends NamedSystem {
    protected override systemGroup() {
        return GameGroup;
    }
}

class ClientOnlySystem extends NamedSystem {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }
}

class ServerOnlySystem extends NamedSystem {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }
}

const ROLE_LIST: readonly SystemCtor<System>[] = [ClientOnlySystem, ServerOnlySystem, LateSystem];

function freshWorld(): World {
    created.length = 0;
    return new World({platform: new MemoryPlatform()});
}

describe("createSystems", () => {
    test("creates every listed system once, in list order, and edges decide the update order", () => {
        const world = freshWorld();
        createSystems(world, [LateSystem, EarlySystem]);
        expect(created).toEqual(["LateSystem", "EarlySystem", "HelperSystem"]);
        const root = world.rootSystemGroup!.systems;
        expect(root.indexOf(world.tryGetSystem(EarlySystem)!)).toBeLessThan(root.indexOf(world.tryGetSystem(LateSystem)!));
    });

    test("keeps systems that already exist, including a group its child made and ones a listed system created", () => {
        const world = freshWorld();
        const helper = world.getOrCreateSystem(HelperSystem);
        createSystems(world, [EarlySystem, HelperSystem, GroupedSystem, GameGroup]);
        createSystems(world, [EarlySystem]);
        expect(created).toEqual(["HelperSystem", "EarlySystem", "GroupedSystem"]);
        expect(world.tryGetSystem(HelperSystem)).toBe(helper);
        expect(world.tryGetSystem(GameGroup)!.systems).toEqual([world.tryGetSystem(GroupedSystem)!]);
    });
});

describe("createSystems with network roles", () => {
    test("roles overlap when they share a bit", () => {
        expect(rolesOverlap(NetworkRoles.Client, NetworkRoles.Client)).toBe(true);
        expect(rolesOverlap(NetworkRoles.Client, NetworkRoles.Server)).toBe(false);
        expect(rolesOverlap(NetworkRoles.Server, NetworkRoles.ClientAndServer)).toBe(true);
        expect(rolesOverlap(NetworkRoles.ClientAndServer, NetworkRoles.Client)).toBe(true);
    });

    test("a world creates its own role's systems and the ones for both; offline, the default, it creates every one", () => {
        const cases: readonly (readonly [NetworkRoles | undefined, readonly string[]])[] = [
            [NetworkRoles.Server, ["ServerOnlySystem", "LateSystem"]],
            [NetworkRoles.Client, ["ClientOnlySystem", "LateSystem"]],
            [undefined, ["ClientOnlySystem", "ServerOnlySystem", "LateSystem"]],
        ];
        for (const [roles, names] of cases) {
            createSystems(freshWorld(), ROLE_LIST, roles);
            expect(created).toEqual([...names]);
        }
    });

    test("a system that already exists stays, whatever its roles", () => {
        const world = freshWorld();
        const existing = world.getOrCreateSystem(ClientOnlySystem);
        createSystems(world, ROLE_LIST, NetworkRoles.Server);
        expect(world.tryGetSystem(ClientOnlySystem)).toBe(existing);
        expect(created).toEqual(["ClientOnlySystem", "ServerOnlySystem", "LateSystem"]);
    });
});
