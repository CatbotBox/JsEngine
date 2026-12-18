import {describe, expect, test} from "../../engine/testing/harness";
import {InspectedSubject} from "./inspectedSubject";
import type {InspectableSubjects} from "./inspectedSubject";

const NOTHING_ELSE: InspectableSubjects = {systemSelected: false, blueprintShown: false};
const GRAPH_SHOWN: InspectableSubjects = {systemSelected: false, blueprintShown: true};
const SYSTEM_AND_GRAPH: InspectableSubjects = {systemSelected: true, blueprintShown: true};
const SYSTEM_ONLY: InspectableSubjects = {systemSelected: true, blueprintShown: false};

describe("InspectedSubject (what the Inspector shows: the last subject the user selected or focused)", () => {
    test("before any graph is followed the Inspector shows the entities, or the selected system", () => {
        const subject = new InspectedSubject();
        expect([subject.shownWith(NOTHING_ELSE), subject.shownWith(GRAPH_SHOWN), subject.shownWith(SYSTEM_AND_GRAPH)]).toEqual(["entity", "entity", "system"]);
    });

    test("following the graph shows the blueprint details while a graph is shown, and the scene's subject once it is hidden", () => {
        const subject = new InspectedSubject();
        subject.followGraph();
        expect([subject.shownWith(GRAPH_SHOWN), subject.shownWith(SYSTEM_AND_GRAPH), subject.shownWith(NOTHING_ELSE), subject.shownWith(SYSTEM_ONLY)]).toEqual(["blueprint", "blueprint", "entity", "system"]);
    });

    test("following the scene again, as selecting an entity or a system does, shows that subject though a graph is still shown", () => {
        const subject = new InspectedSubject();
        subject.followGraph();
        subject.followScene();
        expect([subject.followsGraph, subject.shownWith(GRAPH_SHOWN), subject.shownWith(SYSTEM_AND_GRAPH)]).toEqual([false, "entity", "system"]);
        subject.followGraph();
        expect([subject.followsGraph, subject.shownWith(SYSTEM_AND_GRAPH)]).toEqual([true, "blueprint"]);
    });
});
