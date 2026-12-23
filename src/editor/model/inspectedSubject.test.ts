import {describe, expect, test} from "../../engine/testing/harness";
import {InspectedSubject} from "./inspectedSubject";
import type {InspectableSubjects} from "./inspectedSubject";

const NOTHING_ELSE: InspectableSubjects = {systemSelected: false, blueprintShown: false, fileInspected: false};
const GRAPH_SHOWN: InspectableSubjects = {systemSelected: false, blueprintShown: true, fileInspected: false};
const SYSTEM_AND_GRAPH: InspectableSubjects = {systemSelected: true, blueprintShown: true, fileInspected: false};
const FILE_AND_GRAPH: InspectableSubjects = {systemSelected: false, blueprintShown: true, fileInspected: true};
const SYSTEM_ONLY: InspectableSubjects = {systemSelected: true, blueprintShown: false, fileInspected: false};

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

    test("an inspected file shows its page, unless the graph is followed", () => {
        const subject = new InspectedSubject();
        expect(subject.shownWith(FILE_AND_GRAPH)).toBe("file");
        subject.followGraph();
        expect(subject.shownWith(FILE_AND_GRAPH)).toBe("blueprint");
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
