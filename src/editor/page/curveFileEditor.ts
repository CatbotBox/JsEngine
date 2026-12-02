import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {CURVE_EDITOR_HOOK} from "../project/editorUiHooks";
import type {CurveEditorKind} from "../project/editorUiHooks";
import {curveFileTextWithKeys} from "../model/curveEditing";
import {CURVE_GRAPH_HINT, CurveGraph} from "./curveGraph";
import {createElement} from "./dom";

export interface CurveFileWriter {
    editProjectFile(path: string, label: string, edit: (text: string) => string): Promise<boolean>;
}

const FILE_EDITOR_KIND: CurveEditorKind = "file";
const EDITOR_CLASS = "curve-file";
const HINT_CLASS = "project-preview-hint";
const EDITABLE = true;
const NO_KEYS: readonly EaseCurveKey[] = [];

export class CurveFileEditor {
    public readonly element: HTMLElement;
    private readonly graph: CurveGraph;
    private savedKeys: readonly EaseCurveKey[] = NO_KEYS;

    public constructor(document: Document, public readonly path: string, private readonly writer: CurveFileWriter) {
        this.element = createElement(document, "div", EDITOR_CLASS);
        this.element.setAttribute(CURVE_EDITOR_HOOK, FILE_EDITOR_KIND);
        this.graph = new CurveGraph(document, {
            dragged: () => undefined,
            dragEnded: (keys, _gesture, label) => void this.write(keys, label),
            replaced: (keys, label) => void this.write(keys, label),
        }, `${path} curve`);
        this.element.append(this.graph.element, createElement(document, "p", HINT_CLASS, CURVE_GRAPH_HINT));
    }

    public show(keys: readonly EaseCurveKey[]): void {
        this.savedKeys = keys;
        this.graph.show(keys, EDITABLE);
    }

    private async write(keys: readonly EaseCurveKey[], label: string): Promise<void> {
        const written = await this.writer.editProjectFile(this.path, label, text => curveFileTextWithKeys(text, keys, this.path));
        if (written) this.savedKeys = keys;
        else this.graph.show(this.savedKeys, EDITABLE);
    }
}
