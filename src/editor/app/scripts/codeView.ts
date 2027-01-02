import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {parentEntityOf} from "@jsengine/engine/scene";
import {NOT_IN_TREE, POINTER_FOCUS, UiEvents, UiFocus, UiInteractable, UiKeyHandlers, UiScroll, UiText, UiTextField, UiToggle, UiTreeIndex} from "@jsengine/engine/ui";
import {codeEditingOf, showCodeEditing, TYPESCRIPT_LANGUAGE, UiCodeArea} from "@jsengine/engine/ui/codeArea";
import {CODE_PANEL} from "../../project/dockPanelIds";
import type {CodeDocument} from "../../model/code/codeDocument";
import {
    EditorAppCodeEmpty, EditorAppCodeFind, EditorAppCodeFindAction, EditorAppCodeFindCase, EditorAppCodeFindCount, EditorAppCodeFindText, EditorAppCodeReplaceText, EditorAppCodeStatus, EditorAppCodeText, EditorAppCodeView,
} from "./codeComponents";
import type {CodeFindActionName} from "./codeComponents";
import {findFromCaret, foundText, runFindAction} from "./codeFinding";
import {EditorAppCodeKeys} from "./codeKeys";
import {codeStatusOf} from "./codeStatus";
import {EditorAppPanel} from "./components";
import {openRepairedProject} from "./codeRepairing";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppCode} from "./editorAppCode";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {isWithinMarked} from "./entityAncestry";
import {editorAppHasUnsavedDocuments} from "./projectClosing";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export const NO_FILE_OPEN_TEXT = "No file is open. Open a script from the Project panel, or an error in the Console, to edit it here.";
export const NO_FILE_OPEN_BESIDE_EXTERNAL_TEXT = "No file is open. Right-click a script in the Project panel and choose Open in Code Panel, or double-click an error in the Console, to edit it here.";

const NO_TEXT = "";
const COLOURED_FILE = /\.(?:[cm]?[jt]sx?|json)$/i;

export class EditorAppCodeViewSystem extends EditorAppSystem {
    private readonly _views = this.createEntityQuery([EditorAppCodeView]);
    private readonly _empties = this.createEntityQuery([EditorAppCodeEmpty, UiText]);
    private readonly _texts = this.createEntityQuery([EditorAppCodeText, UiCodeArea]);
    private readonly _statuses = this.createEntityQuery([EditorAppCodeStatus, UiText]);
    private readonly _finds = this.createEntityQuery([EditorAppCodeFind]);
    private readonly _findTexts = this.createEntityQuery([EditorAppCodeFindText, UiTextField]);
    private readonly _replaceTexts = this.createEntityQuery([EditorAppCodeReplaceText, UiTextField]);
    private readonly _findCounts = this.createEntityQuery([EditorAppCodeFindCount, UiText]);
    private readonly _findCases = this.createEntityQuery([EditorAppCodeFindCase, UiToggle]);
    private _keys!: EditorAppCodeKeys;

    private get project(): EditorAppProject {
        return this.world.resources.getOrCreate(EditorAppProject);
    }

    protected onCreate(): void {
        this.requireQueryOrResourceForUpdate(this._views, EditorAppProject);
        this._keys = new EditorAppCodeKeys(this.world, () => this.project.code, action => this.run(action));
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const {project} = this, {code, workspace} = project;
        code.bind(workspace);
        if (project.session?.codeErrors !== undefined) code.showFirstProblem();
        this.rememberFocus(code);
        if (code.repaired && !editorAppHasUnsavedDocuments(project)) void openRepairedProject(project);
        if (code.revealing) {
            code.revealing = false;
            project.ui.showPanel(CODE_PANEL);
        }
        this.handleFinding(code);
        const document = code.active, isShown = document !== undefined;
        for (const view of entitiesIncludingDisabled(this._views)) showIf(this.world, view, isShown);
        const emptyText = workspace?.session.files.openExternally === undefined ? NO_FILE_OPEN_TEXT : NO_FILE_OPEN_BESIDE_EXTERNAL_TEXT;
        for (const empty of entitiesIncludingDisabled(this._empties)) {
            showIf(this.world, empty, !isShown);
            const text = this.entityManager.getComponent<UiText>(empty, UiText)!;
            if (text.text !== emptyText) text.text = emptyText;
        }
        for (const find of entitiesIncludingDisabled(this._finds)) showIf(this.world, find, code.finding);
        if (document === undefined) return;
        for (const area of entitiesIncludingDisabled(this._texts)) this.showDocument(area, document, code);
        this.showTexts(code, document);
        if (code.focusing !== undefined) this.focus(code);
    }

    private rememberFocus(code: EditorAppCode): void {
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (focused === NULL_ENTITY || !this.entityManager.exists(focused)) return;
        if (isWithinMarked(this.world, focused, EditorAppCodeView)) code.focused = true;
        else if (isWithinMarked(this.world, focused, EditorAppPanel)) code.focused = false;
    }

    private canWrite(): boolean {
        return this.project.workspace?.readOnly === false || this.project.session?.codeErrors !== undefined;
    }

    private run(action: CodeFindActionName): void {
        const [replace] = entitiesIncludingDisabled(this._replaceTexts);
        runFindAction(this.project.code, action, replace === undefined ? NO_TEXT : this.entityManager.getComponent<UiTextField>(replace, UiTextField)!.text, this.canWrite());
    }

    private handleFinding(code: EditorAppCode): void {
        const events = this.world.resources.tryGet(UiEvents), {entityManager} = this;
        if (events === undefined) return;
        for (const {target} of events.of("change")) {
            if (!entityManager.exists(target)) continue;
            if (entityManager.hasComponent(target, EditorAppCodeFindText)) code.search = {...code.search, text: entityManager.getComponent<UiTextField>(target, UiTextField)!.text};
            else if (entityManager.hasComponent(target, EditorAppCodeFindCase)) code.search = {...code.search, matchesCase: entityManager.getComponent<UiToggle>(target, UiToggle)!.on};
            else continue;
            findFromCaret(code);
        }
        for (const {target} of events.of("click")) {
            const action = entityManager.exists(target) ? entityManager.getComponent<EditorAppCodeFindAction>(target, EditorAppCodeFindAction)?.action : undefined;
            if (action !== undefined) this.run(action as CodeFindActionName);
        }
    }

    private showDocument(area: Entity, document: CodeDocument, code: EditorAppCode): void {
        const {entityManager, world} = this, shown = entityManager.getComponent<UiCodeArea>(area, UiCodeArea)!, field = entityManager.getComponent<UiTextField>(area, UiTextField)!, {editing, marks, path} = document, language = COLOURED_FILE.test(path) ? TYPESCRIPT_LANGUAGE : undefined;
        if (codeEditingOf(world, area) !== editing || field.text !== editing.text) showCodeEditing(world, area, editing);
        const {colors, scrollbarOrNone} = editorAppLookOf(world).code, container = parentEntityOf(world, area), scroll = container === undefined ? undefined : entityManager.getComponent<UiScroll>(container, UiScroll), search = code.finding ? code.search : undefined, disabled = !this.canWrite();
        if (shown.language !== language) shown.language = language;
        if (shown.colors !== colors) shown.colors = colors;
        if (scroll !== undefined && scrollbarOrNone !== undefined && scroll.thumbColor !== scrollbarOrNone.thumbColor) Object.assign(scroll, scrollbarOrNone);
        if (shown.marks !== marks) shown.marks = marks;
        if (shown.search !== search) shown.search = search;
        const interactable = entityManager.getComponent<UiInteractable>(area, UiInteractable);
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }

    private showTexts(code: EditorAppCode, document: CodeDocument): void {
        const {entityManager} = this, status = codeStatusOf(document), found = code.finding ? foundText(code) : NO_TEXT;
        for (const [query, text] of [[this._statuses, status], [this._findCounts, found]] as const) for (const entity of entitiesIncludingDisabled(query)) {
            const shown = entityManager.getComponent<UiText>(entity, UiText)!;
            if (shown.text !== text) shown.text = text;
        }
        for (const entity of entitiesIncludingDisabled(this._findTexts)) {
            const field = entityManager.getComponent<UiTextField>(entity, UiTextField)!;
            if (field.text !== code.search.text) field.text = code.search.text;
        }
        for (const entity of entitiesIncludingDisabled(this._findCases)) {
            const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle)!;
            if (toggle.on !== code.search.matchesCase) toggle.on = code.search.matchesCase;
        }
    }

    private focus(code: EditorAppCode): void {
        const tree = this.world.resources.tryGet(UiTreeIndex), [target] = entitiesIncludingDisabled(code.focusing === "find" ? this._findTexts : this._texts);
        if (target === undefined || tree === undefined || tree.indexOf(target) === NOT_IN_TREE) return;
        code.focusing = undefined;
        this.world.resources.getOrCreate(UiFocus).focus(target, POINTER_FOCUS);
    }
}
