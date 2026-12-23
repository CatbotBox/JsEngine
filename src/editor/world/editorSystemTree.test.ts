import {afterEach, describe, expect, test} from "../../engine/testing/harness";
import {Component, RerunSystem, System, SystemGroup} from "../../engine/core";
import type {SystemCtor, World} from "../../engine/core";
import {LocalPosition} from "../../engine/translation/localPosition";
import type {EditorSystemNode} from "../editorProtocol";
import {ask, disposeEditorWorlds, editorWorld, failureOf, framesPass} from "./service/editorServiceTestHarness";
import type {Harnessed} from "./service/editorServiceTestHarness";

const ROOT_DEPTH = 0;
const GROUP_CHILD_DEPTH = 1;
const NESTED_GROUP_CHILD_DEPTH = 2;
const PLAIN_WORLD = false;
const DEBUG_WORLD = true;

class Ripe extends Component {
}

class Bruised extends Component {
}

class OrchardGroup extends SystemGroup {
}

class TreeGroup extends SystemGroup {
    override systemGroup(): SystemCtor<SystemGroup> {
        return OrchardGroup;
    }
}

class PickSystem extends System {
    private readonly fruit = this.createEntityQuery([LocalPosition], [Bruised]);

    override systemGroup(): SystemCtor<SystemGroup> {
        return TreeGroup;
    }

    public onUpdate(): void {
        this.fruit.stream({read: {position: LocalPosition}, write: {ripe: Ripe}}).forEach(() => undefined);
    }
}

class AbsentSystem extends System {
    public onUpdate(): void {
    }
}

class SortSystem extends System {
    override systemGroup(): SystemCtor<SystemGroup> {
        return OrchardGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TreeGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [AbsentSystem];
    }

    public onUpdate(): void {
    }
}

class ReshakeSystem extends RerunSystem {
    override systemGroup(): SystemCtor<SystemGroup> {
        return OrchardGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SortSystem];
    }

    override updateLast(): boolean {
        return true;
    }

    public rerunOf(): SystemCtor<System> {
        return TreeGroup;
    }
}

class RipenSystem extends System {
    private readonly fruit = this.createEntityQuery([Ripe]);

    public onUpdate(): void {
        this.fruit.stream({write: {ripe: Ripe}}).forEach(() => undefined);
    }
}

class TasteSystem extends System {
    private readonly fruit = this.createEntityQuery([Ripe, LocalPosition]);

    public onUpdate(): void {
        this.fruit.stream({read: {ripe: Ripe, position: LocalPosition}}).forEach(() => undefined);
    }
}

afterEach(disposeEditorWorlds);

function orchard(debugWorld: boolean): Harnessed {
    return editorWorld((world: World) => {
        world.getOrCreateSystem(ReshakeSystem);
        world.getOrCreateSystem(SortSystem);
        world.getOrCreateSystem(PickSystem);
        world.entityManager.createEntity("apple", [new LocalPosition(), new Ripe()]);
    }, {debugWorld, gameplaySystems: [OrchardGroup]});
}

async function playedOrchardWithoutOrder(): Promise<Harnessed> {
    const harnessed = editorWorld((world: World) => {
        world.getOrCreateSystem(RipenSystem);
        world.getOrCreateSystem(TasteSystem);
        world.entityManager.createEntity("apple", [new LocalPosition(), new Ripe()]);
    });
    await ask(harnessed, {op: "setMode", mode: "play"});
    await framesPass(harnessed);
    return harnessed;
}

function nodeNamed(systems: readonly EditorSystemNode[], name: string): EditorSystemNode | undefined {
    return systems.find(system => system.name === name);
}

describe("listSystems", () => {
    test("lists groups before their children in update order, with depth and the rerun target", async () => {
        const {systems} = await ask(orchard(DEBUG_WORLD), {op: "listSystems"});
        const expectedOrchard = [
            ["OrchardGroup", ROOT_DEPTH, true],
            ["TreeGroup", GROUP_CHILD_DEPTH, true],
            ["PickSystem", NESTED_GROUP_CHILD_DEPTH, false],
            ["SortSystem", GROUP_CHILD_DEPTH, false],
            ["ReshakeSystem", GROUP_CHILD_DEPTH, false],
        ];
        const orchardStart = systems.findIndex(system => system.name === "OrchardGroup");
        const orchardSection = systems.slice(orchardStart, orchardStart + expectedOrchard.length);

        expect(systems.find(system => system.depth === ROOT_DEPTH)?.name).toBe("InputSystem");
        expect(nodeNamed(systems, "RootSystemGroup")).toBeUndefined();
        expect(orchardSection.map(system => [system.name, system.depth, system.isGroup])).toEqual(expectedOrchard);
        expect(nodeNamed(systems, "ReshakeSystem")?.rerunOf).toBe("TreeGroup");
        expect("rerunOf" in nodeNamed(systems, "PickSystem")!).toBe(false);
    });

    test("reports paused, disabled and running state", async () => {
        const harnessed = orchard(DEBUG_WORLD);
        const editing = (await ask(harnessed, {op: "listSystems"})).systems;

        expect(nodeNamed(editing, "OrchardGroup")).toEqual({
            name: "OrchardGroup", depth: ROOT_DEPTH, isGroup: true, enabled: true, running: false, suspendedWhileEditing: true,
            averageMs: 0,
        });
        expect(nodeNamed(editing, "PickSystem")?.suspendedWhileEditing).toBe(true);
        expect(nodeNamed(editing, "SwitchedOffGameplaySystem")?.enabled).toBe(false);

        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);
        const playing = (await ask(harnessed, {op: "listSystems"})).systems;

        expect(nodeNamed(playing, "PickSystem")?.running).toBe(true);
        expect(nodeNamed(playing, "PickSystem")?.suspendedWhileEditing).toBe(false);
        expect(nodeNamed(playing, "PickSystem")?.averageMs).toBeDefined();
    });

    test("names the systems that use the same component data without a stated order", async () => {
        const {systems} = await ask(await playedOrchardWithoutOrder(), {op: "listSystems"});

        expect(systems.filter(system => system.unorderedWith !== undefined).map(system => [system.name, system.unorderedWith])).toEqual([["RipenSystem", ["TasteSystem"]], ["TasteSystem", ["RipenSystem"]]]);
    });

    test("leaves timing out in a world without timing", async () => {
        const {systems} = await ask(orchard(PLAIN_WORLD), {op: "listSystems"});

        expect(systems.some(system => "averageMs" in system)).toBe(false);
    });
});

describe("getSystem", () => {
    test("describes a system's group path, declared order, queries and access once it has run", async () => {
        const harnessed = orchard(DEBUG_WORLD);
        await ask(harnessed, {op: "setMode", mode: "play"});
        expect(await framesPass(harnessed)).toBe(true);

        const pick = await ask(harnessed, {op: "getSystem", name: "PickSystem"});

        expect(pick.groupPath).toEqual(["OrchardGroup", "TreeGroup"]);
        expect(pick.isGroup).toBe(false);
        expect(pick.running).toBe(true);
        expect(pick.accessRecorded).toBe(true);
        expect(pick.averageMs).toBeDefined();
        expect(pick.queries).toEqual([
            {required: ["LocalPosition"], excluded: ["Bruised"], streams: [{read: ["LocalPosition"], write: ["Ripe"], optional: []}]},
        ]);
    });

    test("keeps every declared order edge, including one to a system absent from the world", async () => {
        const sort = await ask(orchard(DEBUG_WORLD), {op: "getSystem", name: "SortSystem"});

        expect(sort.updateAfter).toEqual(["TreeGroup"]);
        expect(sort.updateBefore).toEqual(["AbsentSystem"]);
        expect(sort.updateLast).toBe(false);
        expect(sort.accessRecorded).toBe(false);
        expect(sort.queries).toEqual([]);
    });

    test("shows who runs first and who writes in a pair without a stated order, and whether the system ran at all", async () => {
        const harnessed = await playedOrchardWithoutOrder();
        const ripen = await ask(harnessed, {op: "getSystem", name: "RipenSystem"}), taste = await ask(harnessed, {op: "getSystem", name: "TasteSystem"});

        expect([ripen.orderChecked, ripen.unordered]).toEqual([true, [{name: "TasteSystem", runsFirst: false, shared: [{typeName: "Ripe", writes: true, otherWrites: false}]}]]);
        expect(taste.unordered).toEqual([{name: "RipenSystem", runsFirst: true, shared: [{typeName: "Ripe", writes: false, otherWrites: true}]}]);
        const pick = await ask(orchard(DEBUG_WORLD), {op: "getSystem", name: "PickSystem"});
        expect([pick.orderChecked, pick.unordered]).toEqual([false, []]);
    });

    test("names the group a rerun system updates again", async () => {
        const reshake = await ask(orchard(PLAIN_WORLD), {op: "getSystem", name: "ReshakeSystem"});

        expect(reshake.rerunOf).toBe("TreeGroup");
        expect(reshake.updateAfter).toEqual(["SortSystem"]);
        expect(reshake.updateLast).toBe(true);
        expect("averageMs" in reshake).toBe(false);
    });

    test("rejects a name no system in the world has", async () => {
        expect(await failureOf(ask(orchard(DEBUG_WORLD), {op: "getSystem", name: "AbsentSystem"})))
            .toBe(`Editor request "getSystem" failed: No system AbsentSystem in this world`);
    });
});
