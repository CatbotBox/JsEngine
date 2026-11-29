import {beforeEach, describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {AverageStat} from "../datatypes";
import {DebugWorld, updateOrderLabel} from "./debugWorld";
import {Resource} from "./resource";
import {RerunSystem} from "./rerunSystem";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {SystemGroup} from "./systemGroup";
import {World} from "./world";

const TARGET_PRIORITY = 1;
const REQUESTER_PRIORITY = 2;
const RERUN_PRIORITY = 3;
const OBSERVER_PRIORITY = 4;
const FRAME_MS = 16;
const TICKS = 3;
const ONE_RERUN = 1;
const DISABLED = false, ENABLED = true;
const LISTED = "rerun listed", NOT_LISTED = "rerun not listed";

class RerunRequested extends Resource {
}

class WalkLog extends Resource {
    public readonly entries: string[] = [];
    public requestingRerun = false;
}

class WalkedGroup extends SystemGroup {
    public get walkedSystems(): readonly System[] {
        return this.runningList.systems;
    }
}

class LoggedSystem extends System {
    override systemGroup(): SystemCtor<SystemGroup> {
        return WalkedGroup;
    }

    protected log(): WalkLog {
        return this.world.resources.getOrCreate(WalkLog);
    }

    onUpdate(): void {
    }
}

class TargetSystem extends LoggedSystem {
    override priority(): number {
        return TARGET_PRIORITY;
    }

    override onUpdate(): void {
        this.log().entries.push("target");
    }
}

class RequesterSystem extends LoggedSystem {
    override priority(): number {
        return REQUESTER_PRIORITY;
    }

    override onUpdate(): void {
        const log = this.log();
        log.entries.push("requester");
        if (log.requestingRerun) this.world.resources.insert(new RerunRequested());
    }
}

class TargetRerunSystem extends RerunSystem {
    override systemGroup(): SystemCtor<SystemGroup> {
        return WalkedGroup;
    }

    override priority(): number {
        return RERUN_PRIORITY;
    }

    public rerunOf(): SystemCtor<System> {
        return TargetSystem;
    }

    protected override onCreate(): void {
        super.onCreate();
        this.requireResourceForUpdate(RerunRequested);
    }

    override onUpdate(): void {
        super.onUpdate();
        this.world.resources.remove(RerunRequested);
    }
}

class ObserverSystem extends LoggedSystem {
    override priority(): number {
        return OBSERVER_PRIORITY;
    }

    override onUpdate(): void {
        const group = this.world.tryGetSystem(WalkedGroup)!, rerun = this.world.tryGetSystem(TargetRerunSystem)!;
        this.log().entries.push(group.walkedSystems.includes(rerun) ? LISTED : NOT_LISTED);
    }
}

function createLoggedSystems(world: World): void {
    world.getOrCreateSystem(RequesterSystem);
    world.getOrCreateSystem(ObserverSystem);
    world.getOrCreateSystem(TargetRerunSystem);
}

function stepLog(world: World, requestingRerun: boolean): string[] {
    const log = world.resources.getOrCreate(WalkLog);
    log.entries.length = 0;
    log.requestingRerun = requestingRerun;
    world.step(FRAME_MS);
    return [...log.entries];
}

let world: World;

beforeEach(() => {
    world = new World({platform: new MemoryPlatform()});
    createLoggedSystems(world);
});

describe("RerunSystem", () => {
    test("creating it creates the system it reruns", () => {
        expect(world.tryGetSystem(TargetSystem)).toBeDefined();
    });

    test("a requirement met mid-walk joins it at its place, reruns the target once and leaves before the next system", () => {
        expect(stepLog(world, true)).toEqual(["target", "requester", "target", NOT_LISTED]);
        expect(world.tryGetSystem(TargetRerunSystem)!.requirementsMet).toBe(false);
    });

    test("a tick that meets no requirement never calls it", () => {
        expect(stepLog(world, false)).toEqual(["target", "requester", NOT_LISTED]);
        expect(stepLog(world, true)).toEqual(["target", "requester", "target", NOT_LISTED]);
        expect(stepLog(world, false)).toEqual(["target", "requester", NOT_LISTED]);
    });

    test("disabled it stays out of the walk while requested, and enabled it reruns the pending request once", () => {
        const rerun = world.tryGetSystem(TargetRerunSystem)!;
        rerun.enabled = DISABLED;
        expect(stepLog(world, true)).toEqual(["target", "requester", NOT_LISTED]);
        rerun.enabled = ENABLED;
        expect(stepLog(world, false)).toEqual(["target", "requester", "target", NOT_LISTED]);
        expect(stepLog(world, false)).toEqual(["target", "requester", NOT_LISTED]);
    });
});

function timingSamplesOf(debugWorld: DebugWorld, system: System): number {
    const stats = (debugWorld as unknown as {_systemPerfStat: Map<System, AverageStat>})._systemPerfStat;
    return stats.get(system)!.sampleSize;
}

describe("RerunSystem in a DebugWorld", () => {
    test("the update order labels it ↻ and the name of the system it reruns", () => {
        expect(updateOrderLabel(world.tryGetSystem(TargetRerunSystem)!)).toBe("↻ TargetSystem");
        expect(updateOrderLabel(world.tryGetSystem(TargetSystem)!)).toBe("TargetSystem");
    });

    test("the rerun is timed under its own entry, and the target's entry times only its own passes", () => {
        const debugWorld = new DebugWorld({platform: new MemoryPlatform()});
        createLoggedSystems(debugWorld);
        for (let tick = 0; tick < TICKS; tick++) stepLog(debugWorld, tick === 0);
        expect(timingSamplesOf(debugWorld, debugWorld.tryGetSystem(TargetSystem)!)).toBe(TICKS);
        expect(timingSamplesOf(debugWorld, debugWorld.tryGetSystem(TargetRerunSystem)!)).toBe(ONE_RERUN);
    });
});
