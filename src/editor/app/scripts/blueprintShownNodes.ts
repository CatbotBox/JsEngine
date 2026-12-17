import type {TextColor} from "@jsengine/engine/rendering";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import {EXEC_PIN_TYPE, pinReference} from "../../model/blueprints";
import type {BlueprintNodeLayout, BlueprintPinLayout, BlueprintReportProblem} from "../../model/blueprints";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import {rowCountOf} from "./blueprintNodeBoxes";
import {literalTextOf, nodeKindOf, pinColorOf} from "./blueprintNodeLook";

export interface ShownPin {
    readonly name: string;
    readonly glyph: string | undefined;
    readonly color: TextColor;
    readonly literal: string | undefined;
}

export interface ShownPinRow {
    readonly input: ShownPin | undefined;
    readonly output: ShownPin | undefined;
}

export interface ShownNode {
    readonly title: string;
    readonly header: TextColor;
    readonly width: number;
    readonly height: number;
    readonly headerHeight: number;
    readonly rowHeight: number;
    readonly rows: readonly ShownPinRow[];
    readonly tooltip: string;
}

export interface BlueprintNodeFacts {
    readonly values: SceneJsonObject;
    readonly linkedInputs: ReadonlySet<string>;
    readonly linkedOutputs: ReadonlySet<string>;
    readonly selected: boolean;
    readonly problems: readonly BlueprintReportProblem[];
}

const PROBLEM_SEPARATOR = "\n";

export function problemText(problem: BlueprintReportProblem): string {
    return `${problem.subject}: ${problem.message}`;
}

function headerColorOf(node: BlueprintNodeLayout, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): TextColor {
    if (look.outlinesOrNone !== undefined) return look.headers[nodeKindOf(node)];
    if (facts.selected) return look.selection;
    return facts.problems.length > 0 ? look.problem : look.headers[nodeKindOf(node)];
}

function shownPinOf(placed: BlueprintPinLayout | undefined, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): ShownPin | undefined {
    if (placed === undefined) return undefined;
    const pin = placed.pin, input = pin.direction === "in";
    const linked = (input ? facts.linkedInputs : facts.linkedOutputs).has(pinReference(placed.end));
    const exec = pin.type === EXEC_PIN_TYPE, glyphs = look.glyphsOrNone;
    const glyph = glyphs === undefined ? undefined : exec ? (linked ? glyphs.exec : glyphs.openExec) : (linked ? glyphs.data : glyphs.openData);
    const literal = input && !exec && !linked ? literalTextOf(pin.type, facts.values[pin.name] ?? pin.fallback) : undefined;
    return {name: pin.name, glyph, color: pinColorOf(look, pin.type), literal};
}

export function shownNodeOf(node: BlueprintNodeLayout, box: BlueprintNodeBox, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): ShownNode {
    const inputs = node.pins.filter(placed => placed.pin.direction === "in"), outputs = node.pins.filter(placed => placed.pin.direction === "out");
    const rows = Array.from({length: rowCountOf(node)}, (_, row) => ({input: shownPinOf(inputs[row], facts, look), output: shownPinOf(outputs[row], facts, look)}));
    return {
        title: node.title,
        header: headerColorOf(node, facts, look),
        width: box.width,
        height: box.height,
        headerHeight: box.header,
        rowHeight: box.row,
        rows,
        tooltip: facts.problems.map(problemText).join(PROBLEM_SEPARATOR),
    };
}
