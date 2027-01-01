import type {MarkdownSpan} from "@jsengine/engine/markdown";
import type {TextColor} from "@jsengine/engine/rendering";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import type {BoxRun, FlowRun, InlineTarget, TextLook} from "../flow/flowRun";
import {NO_WORD, NO_WORLD} from "../flow/inlineText";
import type {LiveName} from "../text/exampleMarker";
import {linkTargetOf, writtenTarget} from "../text/linkTarget";
import {liveSpansOf} from "../text/liveSentence";
import type {DocsPalette} from "../../generated/resources";
import {isClassName, nameTarget} from "./classNames";

export interface SentencePlan {
    readonly address: string;
    readonly repositoryUrl: string;
    readonly palette: Readonly<DocsPalette>;
    readonly world: number;
    readonly namesWorld: number;
    readonly valueRun: (name: LiveName, text: string) => BoxRun;
    readonly pressRun: (action: string, text: string) => BoxRun;
}


export function sentenceRuns(spans: readonly MarkdownSpan[], colour: TextColor, font: UiRichTextFont, plan: SentencePlan): readonly FlowRun[] {
    const {palette, world, namesWorld} = plan;
    return liveSpansOf(spans).map((span): FlowRun => {
        if (span.kind === "value") return world === NO_WORLD ? {kind: "text", text: span.text, look: {font, foreground: colour}} : plan.valueRun(span.name, span.text);
        if (span.kind === "press") return world === NO_WORLD ? {kind: "text", text: span.text, look: {font, foreground: colour}} : plan.pressRun(span.action, span.text);
        const {kind, text, link} = span;
        const written = link === undefined ? undefined : writtenTarget(linkTargetOf(plan.address, link, plan.repositoryUrl));
        const target: InlineTarget | undefined = written !== undefined ? {link: written, word: NO_WORD, world: NO_WORLD, reach: "tabStop"}
            : kind === "code" && isClassName(text) ? nameTarget(text, namesWorld, "tabStop") : undefined;
        const foreground = written !== undefined ? palette.link : kind === "text" || kind === "code" ? colour : palette.strong;
        const look: TextLook = kind === "code" ? {font: "code", foreground, background: palette.raised} : {font: kind === "text" ? font : "heading", foreground};
        return {kind: "text", text, look, ...target === undefined ? {} : {target}};
    });
}
