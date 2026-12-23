import {consoleMessagesDuring} from "../testing/consoleCapture";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ManualFrameScheduler} from "../testing/manualFrameScheduler";
import {App} from "./app";
import type {RequestedQuitHandling} from "./app";
import {World} from "./world";
import {DebugWorld} from "./debugWorld";
import {System} from "./system";
import type {SystemCtor} from "./system";
import {QuitSystemGroup} from "./quitSystemGroup";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {Resource} from "./resource";
import {Component} from "./component";
import {MS_PER_SECOND} from "../math/units";

const TICK_RATE = 60;
const TICK_MS = MS_PER_SECOND / TICK_RATE;
const CATCH_UP_TICKS = 3;

class Journal extends Resource {
    public constructor(public readonly worldName: string, public readonly entries: string[]) {
        super();
    }
}

class QuitNow extends Resource {
}

class Marker extends Component {
}

function note(world: World, what: string): void {
    const journal = world.resources.get(Journal);
    journal.entries.push(`${journal.worldName} ${what}`);
}

class Gameplay extends System {
    public onUpdate(): void {
        note(this.world, "gameplay");
        if (this.world.resources.tryGet(QuitNow) !== undefined) this.world.requestQuit();
    }
}

class LateGameplay extends System {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [Gameplay];
    }

    public onUpdate(): void {
        note(this.world, "late gameplay");
    }
}

class FailingGameplay extends System {
    public onUpdate(): void {
        throw new Error("gameplay broke");
    }
}

class Screen extends PresentationSystemGroup {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [Gameplay, LateGameplay];
    }
}

class Draw extends System {
    override systemGroup() {
        return Screen;
    }

    public onUpdate(): void {
        note(this.world, "present");
    }
}

class SaveOnQuit extends System {
    override systemGroup() {
        return QuitSystemGroup;
    }

    public onUpdate(): void {
        note(this.world, "save");
    }
}

class FailingSaveOnQuit extends System {
    override systemGroup() {
        return QuitSystemGroup;
    }

    public onUpdate(): void {
        note(this.world, "failing save");
        throw new Error("disk full");
    }
}

class CloseOnQuit extends System {
    override systemGroup() {
        return QuitSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SaveOnQuit, FailingSaveOnQuit];
    }

    public onUpdate(): void {
        note(this.world, "close");
    }
}

class MarkerOnQuit extends System {
    override systemGroup() {
        return QuitSystemGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate([Marker]);
    }

    public onUpdate(): void {
        note(this.world, "marker quit");
    }
}

class RequestQuitOnQuit extends System {
    override systemGroup() {
        return QuitSystemGroup;
    }

    public onUpdate(): void {
        note(this.world, "quit again");
        this.world.requestQuit();
    }
}

const PLAYED_SYSTEMS: readonly SystemCtor<System>[] = [Gameplay, LateGameplay, Draw];
const QUIT_SYSTEMS: readonly SystemCtor<System>[] = [SaveOnQuit, CloseOnQuit];

function journaled(world: World, name: string, entries: string[], systems: readonly SystemCtor<System>[]): World {
    world.resources.insert(new Journal(name, entries));
    world.onStopped.add(() => entries.push(`${name} stopped`));
    for (const system of systems) world.ensureSystemExists(system);
    return world;
}

function sameWorlds(actual: readonly World[], expected: readonly World[]): boolean {
    return actual.length === expected.length && actual.every((world, index) => world === expected[index]);
}

interface QuitRig {
    readonly entries: string[];
    readonly platform: MemoryPlatform;
    readonly app: App;

    played(): string[];
}

function quitRig(options: {readonly handling?: RequestedQuitHandling, readonly scheduler?: ManualFrameScheduler} = {}): QuitRig {
    const entries: string[] = [];
    const {handling, scheduler} = options;
    const platform = new MemoryPlatform({frameScheduler: scheduler});
    const handleRequestedQuit = handling === undefined ? undefined : () => {
        entries.push("owner");
        return handling;
    };
    return {entries, platform, app: new App({platform, handleRequestedQuit}), played: () => entries.splice(0)};
}

const FRAME = ["first gameplay", "first late gameplay", "first present"];
const QUIT_GROUPS = ["first save", "first close", "second save", "second close"];
const STOPPED = ["first stopped", "second stopped"];

function playedWorlds({app, entries}: QuitRig): readonly [World, World] {
    return [
        journaled(app.createWorld(), "first", entries, [...PLAYED_SYSTEMS, ...QUIT_SYSTEMS]),
        journaled(app.createDebugWorld(), "second", entries, QUIT_SYSTEMS),
    ];
}

function runFrame(platform: MemoryPlatform, scheduler: ManualFrameScheduler, frameTimeMs: number): void {
    platform.setNow(frameTimeMs);
    scheduler.frame(frameTimeMs);
}

describe("App quit", () => {
    for (const [name, handling, asked] of [["without an owner", undefined, []], ["after an owner that lets it proceed", "proceed", ["owner"]]] as const) {
        test(`${name} the quit groups run once per world in creation order after the frame, then every world stops, then the platform quits, once`, () => {
            const rig = quitRig({handling});
            const {app, platform} = rig, worlds = playedWorlds(rig), [first] = worlds;
            platform.onExit(() => rig.entries.push("platform exit"));
            expect([sameWorlds(app.worlds, worlds), first.app === app]).toEqual([true, true]);
            first.step();
            expect(rig.played()).toEqual(FRAME);

            first.resources.insert(new QuitNow());
            first.step();
            expect(rig.played()).toEqual([...FRAME, ...QUIT_GROUPS, ...asked, ...STOPPED, "platform exit"]);
            expect([platform.quitCount, app.worlds.length, app.quitting, app.quitPending]).toEqual([1, 0, true, false]);

            first.requestQuit();
            first.step();
            app.quitAfterFrame();
            platform.exit();
            expect([rig.played(), platform.quitCount]).toEqual([[], 1]);
        });
    }

    test("in the frame loop the quit waits for the frame's remaining ticks and its presentation, then stops the loop", () => {
        const scheduler = new ManualFrameScheduler();
        const {app, entries, platform} = quitRig({scheduler});
        const world = journaled(app.createWorld(), "world", entries, [Gameplay, Draw, SaveOnQuit]);
        world.resources.insert(new QuitNow());
        world.startLoop();
        runFrame(platform, scheduler, CATCH_UP_TICKS * TICK_MS);

        expect(entries).toEqual(["world gameplay", "world gameplay", "world gameplay", "world present", "world save", "world stopped"]);
        expect([scheduler.running, platform.quitCount]).toEqual([false, 1]);
    });

    test("world.stop() alone, and the DebugWorld stop after a throwing system, never run the quit group", () => {
        const {app, entries, platform} = quitRig();
        const unloaded = journaled(app.createWorld(), "unloaded", entries, QUIT_SYSTEMS);
        const failing = journaled(app.createDebugWorld(), "failing", entries, [FailingGameplay, ...QUIT_SYSTEMS]);
        const kept = journaled(app.createWorld(), "kept", entries, QUIT_SYSTEMS);

        unloaded.stop();
        const errors = consoleMessagesDuring("error", () => failing.step());

        expect(entries).toEqual(["unloaded stopped", "failing stopped"]);
        expect(sameWorlds(app.worlds, [kept])).toBe(true);
        expect([errors.length, platform.quitCount]).toEqual([1, 0]);
    });

    test("an external exit runs the quit groups and stops every world without calling platform.quit", () => {
        const rig = quitRig();
        const [, second] = playedWorlds(rig);

        rig.platform.exit();
        second.requestQuit();
        second.step();

        expect(rig.entries).toEqual([...QUIT_GROUPS, ...STOPPED]);
        expect([rig.platform.quitCount, rig.app.quitting]).toEqual([0, true]);
    });

    test("a throwing quit system is logged and blocks neither the other quit systems, the other worlds nor the platform quit", () => {
        const {app, entries, platform} = quitRig();
        const debug = journaled(app.createDebugWorld(), "debug", entries, [FailingSaveOnQuit, CloseOnQuit]);
        journaled(app.createWorld(), "plain", entries, [FailingSaveOnQuit, CloseOnQuit]);

        debug.requestQuit();
        const errors = consoleMessagesDuring("error", () => debug.step());

        expect(entries).toEqual([
            "debug failing save", "debug close", "plain failing save", "plain close",
            "debug stopped", "plain stopped",
        ]);
        expect(errors.map(line => line.includes("FailingSaveOnQuit failed while the app quit") && line.includes("disk full"))).toEqual([true, true]);
        expect(platform.quitCount).toBe(1);
    });

    test("a quit requested before a DebugWorld stops on a throwing system still quits at the end of that frame", () => {
        const {app, entries, platform} = quitRig();
        const world = journaled(app.createDebugWorld(), "world", entries, [Gameplay, FailingGameplay, SaveOnQuit]);
        world.resources.insert(new QuitNow());

        const errors = consoleMessagesDuring("error", () => world.step());

        expect(entries).toEqual(["world gameplay", "world stopped"]);
        expect([errors.length, platform.quitCount]).toEqual([1, 1]);
    });

    test("the quit group never joins its parent's update list, and its systems' requirements still apply", () => {
        const {app, entries} = quitRig();
        const world = journaled(app.createWorld(), "world", entries, [SaveOnQuit, MarkerOnQuit]);
        const quitGroup = world.getOrCreateSystem(QuitSystemGroup);

        world.step();
        quitGroup.enabled = false;
        quitGroup.enabled = true;
        world.step();
        expect(entries).toEqual([]);

        world.requestQuit();
        world.step();
        expect(entries).toEqual(["world save", "world stopped"]);
    });

    test("a world joins only the app it was created for, and without one it cannot request a quit", () => {
        const {app, platform} = quitRig();
        const other = new App({platform});
        const world = new DebugWorld({platform, app: other});
        expect(sameWorlds(other.worlds, [world])).toBe(true);
        expect(() => app.addWorld(world)).toThrow("another app");
        expect(app.worlds.length).toBe(0);
        expect(() => new World({platform}).requestQuit()).toThrow("App.createWorld");
    });
});

describe("App quit handled by an owner", () => {
    test("the owner is asked after every world's quit groups ran and the worlds play on; a later request asks again, and an external exit still stops every world", () => {
        const rig = quitRig({handling: "handled"});
        const {app, platform} = rig, worlds = playedWorlds(rig), [first, second] = worlds;
        first.requestQuit();
        first.step();
        expect(rig.played()).toEqual([...FRAME, ...QUIT_GROUPS, "owner"]);
        expect([platform.quitCount, app.quitting, app.quitPending, sameWorlds(app.worlds, worlds)]).toEqual([0, false, false, true]);

        first.step();
        expect(rig.played()).toEqual(FRAME);
        second.requestQuit();
        second.step();
        expect(rig.played()).toEqual([...QUIT_GROUPS, "owner"]);

        platform.exit();
        expect(rig.played()).toEqual([...QUIT_GROUPS, ...STOPPED]);
        expect([platform.quitCount, app.quitting]).toEqual([0, true]);
    });

    test("in the frame loop a handled quit keeps the loop running and the next frame plays on", () => {
        const scheduler = new ManualFrameScheduler();
        const rig = quitRig({handling: "handled", scheduler});
        const world = journaled(rig.app.createWorld(), "world", rig.entries, [Gameplay, Draw, SaveOnQuit]);
        world.resources.insert(new QuitNow());
        world.startLoop();
        runFrame(rig.platform, scheduler, TICK_MS);
        expect(rig.played()).toEqual(["world gameplay", "world present", "world save", "owner"]);

        world.resources.remove(QuitNow);
        runFrame(rig.platform, scheduler, 2 * TICK_MS);
        expect(rig.played()).toEqual(["world gameplay", "world present"]);
        expect([scheduler.running, rig.platform.quitCount]).toEqual([true, 0]);
        world.pause();
    });

    test("a quit that a quit system requests during a handled quit belongs to that quit", () => {
        const {app, entries} = quitRig({handling: "handled"});
        const world = journaled(app.createWorld(), "world", entries, [RequestQuitOnQuit]);
        world.requestQuit();
        world.step();
        world.step();

        expect(entries).toEqual(["world quit again", "owner"]);
        expect(app.quitPending).toBe(false);
    });
});
