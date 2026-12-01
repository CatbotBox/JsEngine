import {beforeEach, describe, expect, test} from "../testing/harness";
import type {World} from "./world";
import type {EntityManager} from "./entityManager";
import {EntityCommandBufferSystem} from "./entityCommandBufferSystem";
import {PresentationSystemGroup} from "./presentationSystemGroup";
import {RootSystemGroup} from "./rootSystemGroup";
import {FIRST, Lens, loggedWorld, Marker, probe, requireFromOptions, rootGroup, SECOND} from "./runningListTestFixtures";
import type {GroupCtor, ProbeOptions} from "./runningListTestFixtures";

const PRESENTATION_PRIORITY = 1000;
const BETWEEN_PRESENTATION_AND_AFTER_PRIORITY = 1500;
const AFTER_PRESENTATION_PRIORITY = 2000;

function probePresentationGroup(log: string[], name: string, options: ProbeOptions = {}): GroupCtor {
    return class extends PresentationSystemGroup {
        override systemGroup() {
            return RootSystemGroup;
        }

        override priority(): number {
            return options.priority ?? PRESENTATION_PRIORITY;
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
    function slotWorld(presentation: ProbeOptions | undefined): GroupCtor | undefined {
        world.createSystem(probe(log, "before", {group: rootGroup, priority: FIRST}));
        world.createSystem(probe(log, "after", {group: rootGroup, priority: AFTER_PRESENTATION_PRIORITY}));
        if (presentation === undefined) return undefined;
        const Presentation = probePresentationGroup(log, "presentation", presentation);
        world.createSystem(probe(log, "presented", {group: () => Presentation}));
        return Presentation;
    }

    test("the split around the presentation group holds while it is idle, disabled or running", () => {
        const Presentation = slotWorld({all: [[Lens]]})!;
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);

        em.createEntity("lens", [new Lens()]);
        expect(stepLog()).toEqual(["before", "presentation", "presented", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);

        world.tryGetSystem(Presentation)!.enabled = false;
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["after", "before"]);
    });

    test("without a presentation group the whole simulation runs in priority order", () => {
        slotWorld(undefined);
        expect(stepLog()).toEqual(["before", "after"]);
        expect(simulationLog()).toEqual(["before", "after"]);
    });

    test("a presentation group created during a root walk leaves this pass's split alone and joins on the next root update", () => {
        const Presentation = probePresentationGroup(log, "presentation");
        const presented = probe(log, "presented", {group: () => Presentation});
        world.createSystem(probe(log, "creator", {group: rootGroup, priority: FIRST, run: current => current.ensureSystemExists(presented)}));
        world.createSystem(probe(log, "middle", {group: rootGroup, priority: BETWEEN_PRESENTATION_AND_AFTER_PRIORITY}));
        world.createSystem(probe(log, "after", {group: rootGroup, priority: AFTER_PRESENTATION_PRIORITY}));

        expect(simulationLog()).toEqual(["creator", "middle", "after"]);
        expect(world.tryGetSystem(Presentation)).toBeDefined();
        expect(simulationLog()).toEqual(["middle", "after", "creator"]);
        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle", "after"]);
    });

    test("a presentation group created with createSystemNow during a root walk is presented in that step without repeating earlier systems", () => {
        const Presentation = probePresentationGroup(log, "presentation");
        const presented = probe(log, "presented", {group: () => Presentation});
        world.createSystem(probe(log, "creator", {
            group: rootGroup,
            priority: FIRST,
            run: current => {
                if (current.hasSystem(Presentation)) return;
                current.createSystemNow(Presentation);
                current.createSystemNow(presented);
            },
        }));
        world.createSystem(probe(log, "middle", {group: rootGroup, priority: BETWEEN_PRESENTATION_AND_AFTER_PRIORITY}));

        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle"]);
        expect(stepLog()).toEqual(["creator", "presentation", "presented", "middle"]);
    });

    test("a presentation group destroyed during a root walk leaves this pass's split alone and leaves on the next root update", () => {
        const Presentation = slotWorld({})!;
        world.createSystem(probe(log, "middle", {group: rootGroup, priority: BETWEEN_PRESENTATION_AND_AFTER_PRIORITY}));
        world.createSystem(probe(log, "destroyer", {
            group: rootGroup,
            priority: SECOND,
            run: current => {
                if (current.hasSystem(Presentation)) current.removeSystem(Presentation);
            },
        }));

        expect(simulationLog()).toEqual(["middle", "after", "before", "destroyer"]);
        expect(world.hasSystem(Presentation)).toBe(false);
        expect(simulationLog()).toEqual(["before", "destroyer", "middle", "after"]);
        expect(stepLog()).toEqual(["before", "destroyer", "middle", "after"]);
    });

    test("systems made runnable after the slot during a simulation tick run in it; ones before it run in the same tick after it", () => {
        world.getOrCreateSystem(EntityCommandBufferSystem);
        slotWorld({});
        world.createSystem(probe(log, "marked before", {group: rootGroup, priority: SECOND, all: [[Marker]]}));
        world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer().createEntity("m", [new Marker()]);
        expect(simulationLog()).toEqual(["after", "before", "marked before"]);
    });
});
