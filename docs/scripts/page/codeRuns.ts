import {LINE_BREAK_RUN} from "../flow/flowRun";
import type {BoxRun, FlowRun, TextLook} from "../flow/flowRun";
import {codeSpansOf} from "../text/codeLines";
import type {LiveCodeValue} from "../text/liveCode";
import type {DocsPalette} from "../../generated/resources";
import {isClassName, nameTarget, splitAtClassNames} from "./classNames";

export interface CodePlan {
    readonly columns: number;
    readonly palette: Readonly<DocsPalette>;
    readonly namesWorld: number;
    readonly boxes: readonly CodeBox[];
}

export interface CodeBox {
    readonly place: Pick<LiveCodeValue, "start" | "end">;
    readonly run: BoxRun;
}

interface MarkedPlace {
    readonly first: number;
    readonly end: number;
    readonly run: BoxRun;
}

const SPACES = /\s/g;
const LINE_BREAK = "\n";
const NO_TEXT = "";

function charactersIn(code: string): number {
    return code.replace(SPACES, NO_TEXT).length;
}

function isSpace(character: string): boolean {
    return character.trim() === NO_TEXT;
}

function textRuns(text: string, look: TextLook, namesWorld: number): readonly FlowRun[] {
    return splitAtClassNames(text).map((part): FlowRun => {
        const target = isClassName(part) ? nameTarget(part, namesWorld, "pointerOnly") : undefined;
        return {kind: "text", text: part, look, ...target === undefined ? {} : {target}};
    });
}

export function codeRuns(language: string, code: string, {columns, palette, namesWorld, boxes}: CodePlan): readonly FlowRun[] {
    const places = boxes.map(({place: {start, end}, run}): MarkedPlace => {
        const first = charactersIn(code.slice(0, start));
        return {first, end: first + charactersIn(code.slice(start, end)), run};
    });
    const runs: FlowRun[] = [];
    let passed = 0;
    for (const {text, colour} of codeSpansOf(language, code, columns)) {
        const look = {font: "code", foreground: palette[colour ?? "text"]} as const;
        let plain = NO_TEXT;
        const endPlain = (): void => {
            if (plain !== NO_TEXT) runs.push(...textRuns(plain, look, namesWorld));
            plain = NO_TEXT;
        };
        for (const character of text) {
            const place = isSpace(character) ? undefined : places.find(({first, end}) => passed >= first && passed < end);
            if (place !== undefined || character === LINE_BREAK) endPlain();
            if (character === LINE_BREAK) runs.push(LINE_BREAK_RUN);
            else if (place === undefined) plain += character;
            else if (passed === place.first) runs.push(place.run);
            if (!isSpace(character)) passed += character.length;
        }
        endPlain();
    }
    return runs;
}
