import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import type {System, SystemCtor} from "./system";
import {Lens, loggedWorld, Marker, probe, requireFromOptions, rootProbe, systemsAfter, systemsBefore} from "./runningListTestFixtures";
import type {GroupCtor, ProbeOptions} from "./runningListTestFixtures";

interface Slot {
    readonly before: SystemCtor<System>;
    readonly after: SystemCtor<System>;
    readonly presentation: GroupCtor | undefined;
}

function probePresentationGroup(log: string[], name: string, options: ProbeOptions = {}): GroupCtor {
    return class extends PresentationSystemGroup {
        override updateAfter(): readonly SystemCtor<System>[] {
            return systemsAfter(options);
        }

        override updateBefore(): readonly SystemCtor<System>[] {
            return systemsBefore(options);
        }

        protected override onCreate(): void {
            requireFromOptions(options, types => this.requireAnyForUpdate(types), types => this.requireAllForUpdate(types));
        }

        override onUpdate(): void {
            log.push(name);
            super.onUpdate();
        }
    };
}

let world: World;
let em: EntityManager;
let log: string[];
let stepLog: () => string[];
let simulationLog: () => string[];

beforeEach(() => {
    ({world, em, log, stepLog, simulationLog} = loggedWorld());
});

describe("running list: root presentation slot", () => {
    function slotWorld(presentation: ProbeOptions | undefined): Slot {
        const Before = rootProbe(log, "before");
        const After = rootProbe(log, "after", {after: () => [Before], before: () => [EntityCommandBufferSystem]});
        world.createSystem(Before);
        world.createSystem(After);
        if (presentation === undefined) return {before: Before, after: After, presentation: undefined};
        const Presentation = probePresentationGroup(log, "presentation", {...presentation, after: () => [Before], before: () => [After]});
        world.createSystem(probe(log, "presented", {group: () => Presentation}));
        return {before: Before, after: After, presentation: Presentation};
    }

    test("the split around the presentation group holds while it is idle, disabled or running", () => {
        const Presentation = slotWorld({all: [[Lens]]}).presentation!;
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);

        em.createEntity("lens", [new Lens()]);
        expect(stepLog()).toEqual(["before", "presentation", "presented", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);

        world.tryGetSystem(Presentation)!.enabled = false;
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);
    });

    test("without a presentation group the whole simulation runs in update order", () => {
        slotWorld(undefined);
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["before", "after"]);
    });

    test("a presentation group created during a root walk leaves this pass's split alone and joins on the next root update", () => {
        const Creator = rootProbe(log, "creator", {run: current => current.ensureSystemExists(presented)});
        const Middle = rootProbe(log, "middle", {after: () => [Creator]});
        const Presentation = probePresentationGroup(log, "presentation", {after: () => [Creator], before: () => [Middle]});
        const presented = probe(log, "presented", {group: () => Presentation});
        world.createSystem(Creator);
        world.createSystem(Middle);
        world.createSystem(rootProbe(log, "after", {after: () => [Middle]}));

        expect(simulationLog()).toEqual(["creator", "middle", "after"]);
        expect(world.tryGetSystem(Presentation)).toBeDefined();
        expect(simulationLog()).toEqual(["middle", "after", "creator"]);
        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle", "after"]);
    });

    test("a presentation group created with createSystemNow during a root walk is presented in that step without repeating earlier systems", () => {
        const Creator = rootProbe(log, "creator", {
            run: current => {
                if (current.hasSystem(Presentation)) return;
                current.createSystemNow(Presentation);
                current.createSystemNow(presented);
            },
        });
        const Middle = rootProbe(log, "middle", {after: () => [Creator]});
        const Presentation = probePresentationGroup(log, "presentation", {after: () => [Creator], before: () => [Middle]});
        const presented = probe(log, "presented", {group: () => Presentation});
        world.createSystem(Creator);
        world.createSystem(Middle);

        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle"]);
        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle"]);
    });

    test("a presentation group destroyed during a root walk leaves this pass's split alone and leaves on the next root update", () => {
        let Presentation: GroupCtor | undefined;
        const Destroyer = rootProbe(log, "destroyer", {
            after: () => [slot.before],
            before: () => [Presentation!],
            run: current => {
                if (current.hasSystem(Presentation!)) current.removeSystem(Presentation!);
            },
        });
        const Middle = rootProbe(log, "middle", {after: () => [Presentation!, Destroyer], before: () => [slot.after]});
        const slot = slotWorld({});
        Presentation = slot.presentation;
        world.createSystem(Middle);
        world.createSystem(Destroyer);

        expect(simulationLog()).toEqual(["middle", "after", "before", "destroyer"]);
        expect(world.hasSystem(Presentation!)).toBe(false);
        expect(simulationLog()).toEqual(["before", "destroyer", "middle", "after"]);
        expect(stepLog()).toEqual(["before", "destroyer", "middle", "after"]);
    });

    test("systems made runnable after the slot during a simulation tick run in it; ones before it run in the same tick after it", () => {
        world.getOrCreateSystem(EntityCommandBufferSystem);
        const slot = slotWorld({});
        world.createSystem(rootProbe(log, "marked before", {after: () => [slot.before], before: () => [slot.presentation!], all: [[Marker]]}));
        world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().createEntity("m", [new Marker()]);
        expect(simulationLog()).toEqual(["after", "before", "marked before"]);
    });
});
