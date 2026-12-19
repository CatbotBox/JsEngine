import type {TextColor} from "@jsengine/engine/rendering";
import type {SceneJsonObject} from "@jsengine/engine/scene";
import type {BlueprintTraceValues} from "../../model/blueprintDebugTraces";
import {blueprintProblemText, EXEC_PIN_TYPE, literalControlOf, literalTextOf, pinReference, REPLAY_BADGES, REPLAY_TEXTS, settingTextOf, shownLiteralValue, traceValueText, worstSeverityOf} from "../../model/blueprints";
import type {BlueprintNodeLayout, BlueprintPinLayout, BlueprintReportProblem, BlueprintSettingLayout} from "../../model/blueprints";
import {problemColorOf} from "./blueprintLook";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import {rowCountOf} from "./blueprintNodeBoxes";
import {nodeKindOf, pinColorOf} from "./blueprintNodeLook";

export interface ShownPin {
    readonly name: string;
    readonly glyph: string | undefined;
    readonly color: TextColor;
    readonly literal: string | undefined;
    readonly checked: boolean | undefined;
    readonly value: string | undefined;
}

export interface ShownSetting {
    readonly name: string;
    readonly text: string;
}

export interface ShownPinRow {
    readonly input: ShownPin | undefined;
    readonly output: ShownPin | undefined;
    readonly setting: ShownSetting | undefined;
}

export interface ShownNode {
    readonly id: string;
    readonly title: string;
    readonly badge: string | undefined;
    readonly breakpointGlyph: string | undefined;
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
    readonly ran: boolean;
    readonly hit: boolean;
    readonly breakpoint: boolean;
    readonly traced: BlueprintTraceValues | undefined;
}

const TOOLTIP_LINE_SEPARATOR = "\n";

function headerColorOf(node: BlueprintNodeLayout, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): TextColor {
    if (look.outlinesOrNone !== undefined) return look.headers[nodeKindOf(node)];
    if (facts.hit) return look.debug.hit;
    if (facts.selected) return look.selection;
    const severity = worstSeverityOf(facts.problems);
    if (severity !== undefined) return problemColorOf(look, severity);
    return facts.ran ? look.debug.ran : look.headers[nodeKindOf(node)];
}

function tracedTextOf(placed: BlueprintPinLayout, facts: BlueprintNodeFacts): string | undefined {
    const pin = placed.pin, value = facts.traced?.[pin.name];
    return pin.direction === "out" && pin.type !== EXEC_PIN_TYPE && value !== undefined ? traceValueText(pin.type, value) : undefined;
}

function shownPinOf(placed: BlueprintPinLayout | undefined, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): ShownPin | undefined {
    if (placed === undefined) return undefined;
    const pin = placed.pin, input = pin.direction === "in";
    const linked = (input ? facts.linkedInputs : facts.linkedOutputs).has(pinReference(placed.end));
    const exec = pin.type === EXEC_PIN_TYPE, glyphs = look.glyphsOrNone;
    const glyph = glyphs === undefined ? undefined : exec ? (linked ? glyphs.exec : glyphs.openExec) : (linked ? glyphs.data : glyphs.openData);
    const shown = input && !exec && !linked ? shownLiteralValue(pin.type, facts.values[pin.name], pin.fallback) : undefined;
    const checked = literalControlOf(pin.type) === "toggle" && typeof shown === "boolean" ? shown : undefined;
    const literal = checked === undefined ? literalTextOf(pin.type, shown) : undefined;
    return {name: pin.name, glyph, color: pinColorOf(look, pin.type), literal, checked, value: tracedTextOf(placed, facts)};
}

function shownSettingOf(placed: BlueprintSettingLayout | undefined, facts: BlueprintNodeFacts): ShownSetting | undefined {
    return placed === undefined ? undefined : {name: placed.name, text: settingTextOf(facts.values[placed.name])};
}

export function shownNodeOf(node: BlueprintNodeLayout, box: BlueprintNodeBox, facts: BlueprintNodeFacts, look: EditorAppBlueprintLook): ShownNode {
    const inputs = node.pins.filter(placed => placed.pin.direction === "in"), outputs = node.pins.filter(placed => placed.pin.direction === "out");
    const rows = Array.from({length: rowCountOf(node)}, (_, row): ShownPinRow => ({
        input: shownPinOf(inputs[row], facts, look),
        output: shownPinOf(outputs[row], facts, look),
        setting: shownSettingOf(node.settings.find(placed => placed.row === row), facts),
    }));
    return {
        id: node.id,
        title: node.title,
        badge: node.replay === undefined ? undefined : REPLAY_BADGES[node.replay],
        breakpointGlyph: facts.breakpoint ? look.debug.breakpointGlyphOrNone : undefined,
        header: headerColorOf(node, facts, look),
        width: box.width,
        height: box.height,
        headerHeight: box.header,
        rowHeight: box.row,
        rows,
        tooltip: [...node.replay === undefined ? [] : [REPLAY_TEXTS[node.replay]], ...facts.problems.map(problem => blueprintProblemText(problem, "onItsNode"))].join(TOOLTIP_LINE_SEPARATOR),
    };
}
