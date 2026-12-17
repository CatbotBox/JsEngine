import {describe, expect, test} from "../../engine/testing/harness";
import {parseBlueprintFile} from "../../engine/blueprints/blueprintFile";
import type {BlueprintReport} from "../../editor/project/blueprintReportApi";
import {blueprintFixtureCatalog, blueprintFixtureText} from "./blueprintFixtures";
import {blueprintReportOf} from "./blueprintReport";

function report(name: string): BlueprintReport {
    return blueprintReportOf(blueprintFixtureText(name), `blueprints/${name}.blueprint.json`, blueprintFixtureCatalog());
}

function pinsOf(reported: BlueprintReport, id: string): string[] {
    return reported.nodes.find(node => node.id === id)?.pins.map(pin => `${pin.direction} ${pin.name} ${pin.type}${pin.optional === true ? " optional" : ""}`) ?? [];
}

function labelOf(reported: BlueprintReport, id: string): string | undefined {
    const node = reported.nodes.find(each => each.id === id);
    return node === undefined ? undefined : `${node.category}: ${node.title}`;
}

function paletteOf(reported: BlueprintReport, type: string): string[] {
    return reported.palette.filter(entry => entry.type === type).map(entry => `${entry.category}: ${entry.title} ${JSON.stringify(entry.values)}`);
}

describe("blueprint report for functions and custom events", () => {
    test("the palette offers a Call Function entry per callable project function, grouped by its file", () => {
        expect(paletteOf(report("scripts"), "script.call")).toEqual([
            "scripts/scoring: Call announce {\"function\":\"scripts/scoring#announce\"}",
            "scripts/scoring: Call awardBonus {\"function\":\"scripts/scoring#awardBonus\"}",
            "scripts/scoring: Call scaledPoints {\"function\":\"scripts/scoring#scaledPoints\"}",
        ]);
    });

    test("Call Function nodes take a pin per parameter, optional ones optional, and give the result", () => {
        const reported = report("scripts");
        expect(reported.problems).toEqual([]);
        expect(labelOf(reported, "bonus")).toBe("scripts/scoring: Call awardBonus");
        expect(pinsOf(reported, "bonus")).toEqual(["in in exec", "in target entity", "in streak number optional", "in doubled boolean optional", "out then exec", "out result number"]);
        expect(pinsOf(reported, "say")).toEqual(["in in exec", "in message string", "out then exec"]);
    });

    test("the palette offers a call per graph function, and no function entry or return outside a function", () => {
        const reported = report("functions");
        expect(paletteOf(reported, "function.call")).toEqual([
            "Functions: Call addPoints {\"function\":\"addPoints\"}",
            "Functions: Call grade {\"function\":\"grade\"}",
            "Functions: Call reset {\"function\":\"reset\"}",
        ]);
        expect(paletteOf(reported, "function.entry")).toEqual([]);
        expect(paletteOf(reported, "function.return")).toEqual([]);
    });

    test("report nodes cover the event graph and every function, with entry, return and call pins from the function's inputs and outputs", () => {
        const reported = report("functions");
        const document = parseBlueprintFile(blueprintFixtureText("functions"));
        expect(reported.problems).toEqual([]);
        expect(reported.nodes.map(node => node.id)).toEqual([...document.nodes, ...document.functions.flatMap(each => each.nodes)].map(node => node.id));
        expect(pinsOf(reported, "addEntry")).toEqual(["out then exec", "out points number"]);
        expect(pinsOf(reported, "added")).toEqual(["in in exec", "in total number"]);
        expect(pinsOf(reported, "judge")).toEqual(["in in exec", "in score number", "out then exec", "out passed boolean", "out label string"]);
        expect(pinsOf(reported, "resetEntry")).toEqual(["out then exec"]);
        expect(labelOf(reported, "judge")).toBe("Functions: Call grade");
        expect(reported.nodeMap.some(lines => lines.nodeId === "added")).toBe(true);
    });

    test("the palette offers a raise per custom event, and custom event and raise nodes carry the event's parameters", () => {
        const reported = report("customEvents");
        expect(reported.problems).toEqual([]);
        expect(paletteOf(reported, "event.raise")).toEqual([
            "Events: Raise Alarm.ignored {\"event\":\"Alarm.ignored\"}",
            "Events: Raise Alarm.quiet {\"event\":\"Alarm.quiet\"}",
            "Events: Raise Alarm.rang {\"event\":\"Alarm.rang\"}",
        ]);
        expect(labelOf(reported, "rang")).toBe("Events: Custom Event rang");
        expect(pinsOf(reported, "rang")).toEqual(["out then exec", "out loudness number", "out source entity", "out at vec3"]);
        expect(pinsOf(reported, "raiseRang")).toEqual(["in in exec", "in entity entity", "in loudness number", "in source entity", "in at vec3", "out then exec"]);
    });
});
