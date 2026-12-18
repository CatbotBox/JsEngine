import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {Component, System} from "../../engine/core";
import type {ComponentCtor, SystemCtor, World} from "../../engine/core";
import {LocalPosition} from "../../engine/translation";
import type {EditorBlueprintSource, EditorEvent} from "../../editor/editorProtocol";
import {ask, disposeEditorWorlds, editorWorld, waitUntil} from "../../editor/world/service/editorServiceTestHarness";
import type {Harnessed} from "../../editor/world/service/editorServiceTestHarness";
import {addPoints, Scorer} from "./fixtures/generated/functions";
import {Walker, WalkerSystem} from "./fixtures/generated/vectors";

const WALKER_SOURCE = {graph: "Walker", path: "src/toolchain/blueprints/fixtures/vectors.blueprint.json"};
const SCORER_SOURCE = {graph: "Scorer", path: "src/toolchain/blueprints/fixtures/functions.blueprint.json"};
const POINTS = 2;
const SCORER_ROWS = {} as const;
const WITH_ENTITY = {includeEntity: true} as const;

type ConsoleEvent = Extract<EditorEvent, {kind: "console"}>;

class AwardingSystem extends System {
    private readonly scorers = this.createEntityQuery([Scorer]);

    public onUpdate(): void {
        this.scorers.stream(SCORER_ROWS, WITH_ENTITY).forEach(({entity}) => addPoints(this.world, entity, POINTS));
    }
}

class FailingAfterAwardSystem extends AwardingSystem {
    public override onUpdate(): void {
        super.onUpdate();
        throw new Error("hand-written failure");
    }
}

let tracedBefore: boolean | undefined;

beforeEach(() => {
    tracedBefore = globalThis.JSENGINE_BLUEPRINT_TRACE;
    globalThis.JSENGINE_BLUEPRINT_TRACE = true;
});

afterEach(() => {
    disposeEditorWorlds();
    globalThis.JSENGINE_BLUEPRINT_TRACE = tracedBefore;
});

async function playingWorld(system: SystemCtor<System>, owner: Component, components: readonly ComponentCtor<Component>[]): Promise<Harnessed> {
    const harnessed = editorWorld((world: World) => {
        world.getOrCreateSystem(system);
        world.entityManager.createEntity("owner", [new LocalPosition(), owner]);
    }, {debugWorld: true, drivenFrames: false, gameplaySystems: [system], register: registry => registry.registerComponentClasses([...components])});
    await ask(harnessed, {op: "setMode", mode: "play"});
    return harnessed;
}

async function failureAfterOneFrame(harnessed: Harnessed): Promise<ConsoleEvent> {
    harnessed.frameAfter(harnessed.world.loopTiming.tickDeltaMs);
    const failed = () => harnessed.events.find((event): event is ConsoleEvent => event.kind === "console" && event.level === "error");
    expect(await waitUntil(() => failed() !== undefined)).toBe(true);
    return failed()!;
}

function makeUnreadable(component: Component, field: string): void {
    Object.defineProperty(component, field, {get: () => {
        throw new Error(`${field} unreadable`);
    }, set: () => undefined});
}

describe("the console names the blueprint node a system failure came from", () => {
    test("a pure node that throws while another node reads its value is named, not the node that read it", async () => {
        const walker = new Walker();
        const harnessed = await playingWorld(WalkerSystem, walker, [Walker]);
        makeUnreadable(walker, "lift");
        const source: EditorBlueprintSource = {...WALKER_SOURCE, nodeId: "lift"};
        expect((await failureAfterOneFrame(harnessed)).blueprint).toEqual(source);
    });

    test("a pure node whose own computation throws is named even after its inputs were read", async () => {
        const walker = new Walker();
        const harnessed = await playingWorld(WalkerSystem, walker, [Walker]);
        Object.assign(walker, {aim: undefined});
        const source: EditorBlueprintSource = {...WALKER_SOURCE, nodeId: "aimSplit"};
        expect((await failureAfterOneFrame(harnessed)).blueprint).toEqual(source);
    });

    test("a graph function that throws while a hand-written system calls it is named on that system's failure", async () => {
        const scorer = new Scorer();
        const harnessed = await playingWorld(AwardingSystem, scorer, [Scorer]);
        makeUnreadable(scorer, "total");
        const source: EditorBlueprintSource = {...SCORER_SOURCE, nodeId: "current"};
        expect((await failureAfterOneFrame(harnessed)).blueprint).toEqual(source);
    });

    test("a hand-written system that fails after a graph function returned is not blamed on the graph", async () => {
        const harnessed = await playingWorld(FailingAfterAwardSystem, new Scorer(), [Scorer]);
        expect((await failureAfterOneFrame(harnessed)).blueprint).toBeUndefined();
    });
});
