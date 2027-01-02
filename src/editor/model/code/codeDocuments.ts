import type {ChoiceOption} from "../editorPrompts";
import type {SavingDocuments} from "../fileConflicts";
import type {KeptText} from "../keptChanges";
import {normalizeProjectPath} from "../projectFiles";
import {CodeDocument} from "./codeDocument";
import {codeMarksOf} from "./codeMarks";
import {codeProblemOf} from "./codePlaces";
import type {CodeProblem} from "./codePlaces";

type CloseChoice = "save" | "discard";

export const UNSAVED_CODE_TITLE = "Unsaved changes";

const CLOSE_CHOICES: readonly ChoiceOption<CloseChoice>[] = [{label: "Save", value: "save", primary: true}, {label: "Don't save", value: "discard"}];
const NOT_SUBSCRIBED = (): void => undefined;

export class CodeDocuments {
    private readonly opened = new Map<string, CodeDocument>();
    private readonly closing = new Set<string>();
    private problems: readonly CodeProblem[] = [];
    private activePath: string | undefined;
    private unsubscribeFiles = NOT_SUBSCRIBED;

    public constructor(private readonly host: SavingDocuments) {
        this.rebind();
    }

    public get paths(): readonly string[] {
        return [...this.opened.keys()];
    }

    public get active(): CodeDocument | undefined {
        return this.activePath === undefined ? undefined : this.opened.get(this.activePath);
    }

    public get anyDirty(): boolean {
        return [...this.opened.values()].some(document => document.dirty);
    }

    public get unsavedPaths(): string[] {
        return [...this.opened.values()].filter(document => document.dirty).map(({path}) => path);
    }

    public documentOf(path: string): CodeDocument | undefined {
        return this.opened.get(normalizeProjectPath(path));
    }

    public async open(path: string): Promise<CodeDocument> {
        const normalized = normalizeProjectPath(path), existing = this.opened.get(normalized);
        this.activePath = normalized;
        if (existing !== undefined) {
            await (existing.isLoaded ? existing.whenSettled() : existing.load());
            return existing;
        }
        const document = new CodeDocument(normalized, this.host);
        this.opened.set(normalized, document);
        await document.load();
        this.markProblems(document);
        return document;
    }

    public activate(path: string): void {
        const normalized = normalizeProjectPath(path);
        if (this.opened.has(normalized)) this.activePath = normalized;
    }

    public async close(path: string): Promise<boolean> {
        const normalized = normalizeProjectPath(path), document = this.opened.get(normalized);
        if (document === undefined) return true;
        if (this.closing.has(normalized)) return false;
        this.closing.add(normalized);
        try {
            if (document.dirty) {
                const choice = await this.host.prompts.askForChoice<CloseChoice>({title: UNSAVED_CODE_TITLE, message: `${normalized} has unsaved changes.`, choices: CLOSE_CHOICES});
                if (choice === undefined || (choice === "save" && !(await document.save()))) return false;
                if (choice === "save" && document.dirty) return false;
            }
        } finally {
            this.closing.delete(normalized);
        }
        if (this.opened.get(normalized) !== document) return true;
        const index = this.paths.indexOf(normalized);
        this.opened.delete(normalized);
        if (this.activePath === normalized) this.activePath = this.paths[Math.min(index, this.opened.size - 1)];
        return true;
    }

    public async saveAll(): Promise<void> {
        for (const document of [...this.opened.values()]) if (document.dirty) await document.save();
    }

    public report(lines: readonly string[]): void {
        this.problems = lines.flatMap(line => codeProblemOf(line) ?? []);
        for (const document of this.opened.values()) this.markProblems(document);
    }

    public changesToKeep(): KeptText[] {
        return [...this.opened.values()].flatMap(document => document.changesToKeep() ?? []);
    }

    public async restoreChanges(kept: KeptText): Promise<void> {
        const document = await this.open(kept.path);
        if (document.problem !== undefined) throw new Error(document.problem);
        document.restoreChanges(kept);
    }

    public async whenSettled(): Promise<void> {
        await Promise.all([...this.opened.values()].map(document => document.whenSettled()));
    }

    public rebind(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = this.host.files().onChange(({paths}) => {
            for (const path of new Set(paths.map(normalizeProjectPath))) void this.fileChanged(path);
        });
    }

    public dispose(): void {
        this.unsubscribeFiles();
        this.unsubscribeFiles = NOT_SUBSCRIBED;
        this.opened.clear();
        this.activePath = undefined;
    }

    private markProblems(document: CodeDocument): void {
        document.report(codeMarksOf(this.problems, document.path));
    }

    private async fileChanged(path: string): Promise<void> {
        const document = this.opened.get(path);
        if (document === undefined) return;
        await document.fileChanged();
        if (this.opened.get(path) !== document || !await document.isRemoved()) return;
        if (await this.close(path)) this.host.notice("info", `${path} was removed from the project, so it closed`);
    }
}
