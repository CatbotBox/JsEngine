import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "./world";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {createSystems} from "./createSystems";
import {NetworkRoles, rolesOverlap} from "./networkRoles";

const LATE_PRIORITY = 10;
const EARLY_PRIORITY = -10;
const created: string[] = [];

class LateSystem extends System {
    override priority(): number {
        return LATE_PRIORITY;
    }

    protected onCreate(): void {
        created.push("LateSystem");
    }

    public onUpdate(): void {
    }
}

class EarlySystem extends System {
    override priority(): number {
        return EARLY_PRIORITY;
    }

    protected onCreate(): void {
        created.push("EarlySystem");
        this.world.getOrCreateSystem(HelperSystem);
    }

    public onUpdate(): void {
    }
}

class HelperSystem extends System {
    protected onCreate(): void {
        created.push("HelperSystem");
    }

    public onUpdate(): void {
    }
}

class GameGroup extends SystemGroup {
    protected onCreate(): void {
        created.push("GameGroup");
    }
}

class GroupedSystem extends System {
    protected override systemGroup() {
        return GameGroup;
    }

    protected onCreate(): void {
        created.push("GroupedSystem");
    }

    public onUpdate(): void {
    }
}

class ClientOnlySystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected onCreate(): void {
        created.push("ClientOnlySystem");
    }

    public onUpdate(): void {
    }
}

class ServerOnlySystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected onCreate(): void {
        created.push("ServerOnlySystem");
    }

    public onUpdate(): void {
    }
}

const ROLE_LIST: readonly SystemCtor<System>[] = [ClientOnlySystem, ServerOnlySystem, LateSystem];

function freshWorld(): World {
    created.length = 0;
    return new World({platform: new MemoryPlatform()});
}

describe("createSystems", () => {
    test("creates every listed system once, in list order, and priorities decide the update order", () => {
        const world = freshWorld();
        const list: readonly SystemCtor<System>[] = [LateSystem, EarlySystem];
        createSystems(world, list);
        expect(created).toEqual(["LateSystem", "EarlySystem", "HelperSystem"]);
        const simulation = world.simulationSystemGroup!.systems;
        expect(simulation.indexOf(world.tryGetSystem(EarlySystem)!)).toBeLessThan(simulation.indexOf(world.tryGetSystem(LateSystem)!));
    });

    test("keeps systems that already exist, including ones a listed system created in its onCreate", () => {
        const world = freshWorld();
        const helper = world.getOrCreateSystem(HelperSystem);
        createSystems(world, [EarlySystem, HelperSystem]);
        createSystems(world, [EarlySystem]);
        expect(created).toEqual(["HelperSystem", "EarlySystem"]);
        expect(world.tryGetSystem(HelperSystem)).toBe(helper);
    });

    test("a group listed after its child is the group the child already made", () => {
        const world = freshWorld();
        createSystems(world, [GroupedSystem, GameGroup]);
        expect(created).toEqual(["GameGroup", "GroupedSystem"]);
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

    test("systems default to both roles", () => {
        expect(freshWorld().getOrCreateSystem(LateSystem).networkRoles()).toBe(NetworkRoles.ClientAndServer);
    });

    test("a server world creates server-only and default systems and never runs a client-only system's onCreate", () => {
        const world = freshWorld();
        createSystems(world, ROLE_LIST, NetworkRoles.Server);
        expect(created).toEqual(["ServerOnlySystem", "LateSystem"]);
        expect(world.hasSystem(ClientOnlySystem)).toBe(false);
        expect(world.hasSystem(ServerOnlySystem)).toBe(true);
    });

    test("a client world creates client-only and default systems and skips server-only ones", () => {
        const world = freshWorld();
        createSystems(world, ROLE_LIST, NetworkRoles.Client);
        expect(created).toEqual(["ClientOnlySystem", "LateSystem"]);
        expect(world.hasSystem(ServerOnlySystem)).toBe(false);
    });

    test("an offline world, the default, creates every system", () => {
        const world = freshWorld();
        createSystems(world, ROLE_LIST);
        expect(created).toEqual(["ClientOnlySystem", "ServerOnlySystem", "LateSystem"]);
    });

    test("a system that already exists stays, whatever its roles", () => {
        const world = freshWorld();
        const existing = world.getOrCreateSystem(ClientOnlySystem);
        createSystems(world, ROLE_LIST, NetworkRoles.Server);
        expect(world.tryGetSystem(ClientOnlySystem)).toBe(existing);
        expect(created).toEqual(["ClientOnlySystem", "ServerOnlySystem", "LateSystem"]);
    });
});
