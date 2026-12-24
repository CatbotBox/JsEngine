import type {Entity} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";

export interface TextLook {
    readonly font: UiRichTextFont;
    readonly foreground: TextColor;
    readonly background?: TextColor;
}

export type TargetReach = "tabStop" | "pointerOnly";

export interface InlineTarget {
    readonly link: string;
    readonly word: string;
    readonly world: number;
    readonly reach: TargetReach;
}

export interface FlowBox {
    readonly entity: Entity;
    readonly columns: number;
}

export interface TextRun {
    readonly kind: "text";
    readonly text: string;
    readonly look: TextLook;
    readonly target?: InlineTarget;
}

export interface BoxRun {
    readonly kind: "box";
    readonly boxIn: (parent: Entity) => FlowBox;
}

export interface BreakRun {
    readonly kind: "break";
}

export type FlowRun = TextRun | BoxRun | BreakRun;

export const LINE_BREAK_RUN: BreakRun = {kind: "break"};
