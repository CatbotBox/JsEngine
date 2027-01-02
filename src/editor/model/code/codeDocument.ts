import {errorText} from "../../../engine/debugging/errorText";
import {CodeEditing} from "../../../engine/ui/codeArea/codeEditing";
import {NO_CODE_MARKS} from "../../../engine/ui/codeArea/uiCodeArea";
import type {CodeMark} from "../../../engine/ui/codeArea/uiCodeArea";
import {projectFileVersionOf} from "../../project/projectFileVersions";
import {writeAskingOnConflict} from "../fileConflicts";
import type {SavingDocuments} from "../fileConflicts";
import type {KeptText} from "../keptChanges";
import {readVersionedText} from "../loadedFileVersions";
import {normalizeProjectPath} from "../projectFiles";
import {marksAfterEdits} from "./codeMarks";
import type {CodePosition} from "./codePlaces";

export const NOT_TEXT_PROBLEM = "this file is not UTF-8 text";

const LINE_BREAK = "\n", WINDOWS_LINE_BREAK = "\r\n";
const EVERY_LINE_BREAK = /\r\n?/g;
const NUL_CHARACTER = "\u0000";
const BYTE_ORDER_MARK = String.fromCodePoint(0xfeff);

interface FileForm {
    readonly start: string;
    readonly lineBreak: string;
}

const PLAIN_FORM: FileForm = {start: "", lineBreak: LINE_BREAK};

function formOf(fileText: string): FileForm {
    return {start: fileText.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK : "", lineBreak: fileText.includes(WINDOWS_LINE_BREAK) ? WINDOWS_LINE_BREAK : LINE_BREAK};
}

function shownTextOf(fileText: string, {start}: FileForm): string {
    return fileText.slice(start.length).replace(EVERY_LINE_BREAK, LINE_BREAK);
}

function indexOfPlace(text: string, {line, column}: CodePosition): number {
    const lines = text.split(LINE_BREAK), shown = Math.min(line, lines.length - 1);
    return [...lines.slice(0, shown).join(LINE_BREAK) + (shown === 0 ? "" : LINE_BREAK) + lines[shown].slice(0, column)].length;
}

export class CodeDocument {
    public readonly editing = new CodeEditing();
    private form = PLAIN_FORM;
    private savedText: string | undefined;
    private loadProblem: string | undefined;
    private diskChanged = false;
    private loading: Promise<void> = Promise.resolve();
    private reportedMarks: readonly CodeMark[] = NO_CODE_MARKS;
    private reportedText = "";
    private shiftedMarks: readonly CodeMark[] = NO_CODE_MARKS;
    private shiftedFor: string | undefined;

    public constructor(public readonly path: string, private readonly host: SavingDocuments) {
    }

    public get isLoaded(): boolean {
        return this.savedText !== undefined;
    }

    public get dirty(): boolean {
        return this.savedText !== undefined && this.editing.text !== this.savedText;
    }

    public get problem(): string | undefined {
        return this.loadProblem;
    }

    public get changedOnDisk(): boolean {
        return this.diskChanged;
    }

    public get marks(): readonly CodeMark[] {
        const {text} = this.editing;
        if (this.shiftedFor !== text) {
            this.shiftedFor = text;
            this.shiftedMarks = marksAfterEdits(this.reportedMarks, this.reportedText, text);
        }
        return this.shiftedMarks;
    }

    public report(marks: readonly CodeMark[]): void {
        this.reportedMarks = marks;
        this.reportedText = this.savedText ?? "";
        this.shiftedFor = undefined;
    }

    public goTo(place: CodePosition): void {
        this.editing.placeCaretAt(indexOfPlace(this.editing.text, place), false);
    }

    public load(): Promise<void> {
        return this.inTurn(() => this.loadFromDisk());
    }

    public fileChanged(): Promise<void> {
        return this.load();
    }

    public changesToKeep(): KeptText | undefined {
        return this.dirty ? {path: this.path, text: this.fileText(this.editing.text), baseVersion: this.host.fileVersions.of(this.path)} : undefined;
    }

    public restoreChanges({text, baseVersion}: KeptText): void {
        const versions = this.host.fileVersions;
        if (baseVersion !== undefined && baseVersion !== versions.of(this.path)) {
            versions.remember(this.path, baseVersion);
            this.diskChanged = true;
        }
        this.showText(shownTextOf(text, formOf(text)));
    }

    public async save(): Promise<boolean> {
        if (this.savedText === undefined) return false;
        const {text} = this.editing;
        try {
            const outcome = await writeAskingOnConflict(this.host, this.path, this.fileText(text));
            if (outcome === "reloadTheirs") await this.inTurn(() => this.takeFromDisk());
            if (outcome !== "saved") return false;
        } catch (error) {
            this.host.notice("error", `${this.path} was not saved: ${errorText(error)}`);
            return false;
        }
        this.savedText = text;
        this.diskChanged = false;
        return true;
    }

    public async isRemoved(): Promise<boolean> {
        const entries = await this.host.files().list().catch(() => undefined);
        return entries !== undefined && !entries.some(entry => normalizeProjectPath(entry.path) === this.path);
    }

    public whenSettled(): Promise<void> {
        return this.loading;
    }

    private inTurn(work: () => Promise<void>): Promise<void> {
        return this.loading = this.loading.then(work);
    }

    private fileText(text: string): string {
        const {start, lineBreak} = this.form;
        return start + (lineBreak === LINE_BREAK ? text : text.replaceAll(LINE_BREAK, lineBreak));
    }

    private async loadFromDisk(): Promise<void> {
        const {path, host} = this;
        try {
            const {text, version} = await readVersionedText(host.files(), path), form = formOf(text), shown = shownTextOf(text, form);
            if (text.includes(NUL_CHARACTER) || await projectFileVersionOf(text) !== version) throw new Error(NOT_TEXT_PROBLEM);
            if (this.dirty && shown !== this.savedText && shown !== this.editing.text) {
                this.diskChanged = true;
                return;
            }
            const isNewText = shown !== this.editing.text && !this.dirty;
            host.fileVersions.remember(path, version);
            this.form = form;
            this.diskChanged = false;
            this.loadProblem = undefined;
            if (isNewText) this.showText(shown);
            this.savedText = shown;
        } catch (error) {
            if (this.savedText === undefined) this.loadProblem = errorText(error);
            else if (this.dirty) this.diskChanged = true;
        }
    }

    private async takeFromDisk(): Promise<void> {
        const {text, version} = await readVersionedText(this.host.files(), this.path), form = formOf(text), shown = shownTextOf(text, form);
        this.host.fileVersions.remember(this.path, version);
        this.form = form;
        this.diskChanged = false;
        this.showText(shown);
        this.savedText = shown;
    }

    private showText(text: string): void {
        const {editing} = this, {caret} = editing;
        if (this.savedText === undefined) {
            editing.reset(text);
            editing.placeCaretAt(0, false);
            return;
        }
        editing.replaceRanges([{start: 0, end: editing.length}], text);
        editing.placeCaretAt(Math.min(caret, editing.length), false);
    }
}
