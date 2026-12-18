import type {BlueprintDocument} from "../../../engine/blueprints/blueprintDocument";
import {blueprintJsonText, parseBlueprintFile} from "../../../engine/blueprints/blueprintFile";
import type {BlueprintReport} from "../../project/blueprintReportApi";
import type {BlueprintState} from "./blueprintGraphJson";
import {blueprintLayoutOf} from "./blueprintLayout";
import type {BlueprintGraphLayout} from "./blueprintLayout";
import type {BlueprintTextMeasure} from "./blueprintNodeWidths";

interface LayoutMemo {
    readonly document: BlueprintDocument;
    readonly report: BlueprintReport | undefined;
    readonly measure: BlueprintTextMeasure;
    readonly layout: BlueprintGraphLayout;
}

export class BlueprintStateMemos {
    private readonly texts = new WeakMap<BlueprintState, string>();
    private readonly documents = new WeakMap<BlueprintState, BlueprintDocument>();
    private layoutMemo: LayoutMemo | undefined;

    public constructor(private readonly path: string) {
    }

    public textOf(state: BlueprintState): string {
        let text = this.texts.get(state);
        if (text === undefined) {
            text = blueprintJsonText(state);
            this.texts.set(state, text);
        }
        return text;
    }

    public documentOf(state: BlueprintState): BlueprintDocument {
        let document = this.documents.get(state);
        if (document === undefined) {
            document = parseBlueprintFile(state, this.path);
            this.documents.set(state, document);
        }
        return document;
    }

    public layoutOf(document: BlueprintDocument, reportOrUndefined: BlueprintReport | undefined, measure: BlueprintTextMeasure): BlueprintGraphLayout {
        const memo = this.layoutMemo;
        if (memo !== undefined && memo.document === document && memo.report === reportOrUndefined && memo.measure === measure) return memo.layout;
        const layout = blueprintLayoutOf(document, reportOrUndefined, measure);
        this.layoutMemo = {document, report: reportOrUndefined, measure, layout};
        return layout;
    }
}
