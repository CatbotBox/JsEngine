import {TextColor} from "../../rendering/textColor";
import {UiNodeComponent} from "../node/uiNodeComponent";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";
import {CodeTokenKind} from "./codeTokens";
import type {CodeLanguage} from "./codeTokens";
import {UiCodeAreaState} from "./uiCodeAreaState";

export const CodeMarkKind = {
    Error: "error",
    Warning: "warning",
} as const;

export type CodeMarkKind = typeof CodeMarkKind[keyof typeof CodeMarkKind];

export interface CodeMark {
    readonly line: number;
    readonly column: number;
    readonly kind: CodeMarkKind;
    readonly message: string;
}

export interface CodeSearch {
    readonly text: string;
    readonly matchesCase: boolean;
}

export interface CodeAreaColors {
    readonly tokens: Readonly<Record<CodeTokenKind, TextColor>>;
    readonly gutter: TextColor;
    readonly caretLine: TextColor;
    readonly bracket: TextColor;
    readonly match: TextColor;
    readonly error: TextColor;
    readonly warning: TextColor;
}

export function defaultCodeAreaColors(): CodeAreaColors {
    return {
        tokens: {
            [CodeTokenKind.Plain]: TextColor.DEFAULT,
            [CodeTokenKind.Keyword]: TextColor.BRIGHT_BLUE,
            [CodeTokenKind.Type]: TextColor.CYAN,
            [CodeTokenKind.Text]: TextColor.GREEN,
            [CodeTokenKind.Number]: TextColor.YELLOW,
            [CodeTokenKind.Comment]: TextColor.BRIGHT_BLACK,
            [CodeTokenKind.Mark]: TextColor.MAGENTA,
        },
        gutter: TextColor.BRIGHT_BLACK,
        caretLine: TextColor.DEFAULT,
        bracket: TextColor.BRIGHT_BLACK,
        match: TextColor.YELLOW,
        error: TextColor.RED,
        warning: TextColor.YELLOW,
    };
}

export const NO_CODE_MARKS: readonly CodeMark[] = [];

export class UiCodeArea extends UiNodeComponent {
    static override readonly requires = [UiTextField, UiCodeAreaState, UiSize];

    public language: CodeLanguage | undefined = undefined;
    public marks: readonly CodeMark[] = NO_CODE_MARKS;
    public search: CodeSearch | undefined = undefined;
    public colors: CodeAreaColors = defaultCodeAreaColors();
}
