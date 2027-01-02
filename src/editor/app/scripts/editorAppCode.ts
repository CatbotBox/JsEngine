import {errorText} from "@jsengine/engine/debugging";
import type {CodeSearch} from "@jsengine/engine/ui/codeArea";
import type {CodeDocument} from "../../model/code/codeDocument";
import {CodeDocuments} from "../../model/code/codeDocuments";
import {codeProblemOf} from "../../model/code/codePlaces";
import type {CodeFilePlace} from "../../model/code/codePlaces";
import type {EditorSession} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";

export type CodeFocusTarget = "text" | "find";

const NO_PROBLEMS: readonly string[] = [];

export class EditorAppCode {
    public focused = false;
    public revealing = false;
    public focusing: CodeFocusTarget | undefined;
    public finding = false;
    public repaired = false;
    private problemShown = false;
    public search: CodeSearch = {text: "", matchesCase: false};
    private bound: CodeDocuments | undefined;
    private workspace: EditorWorkspace | undefined;
    private session: EditorSession | undefined;
    private problemLines = NO_PROBLEMS;

    public get documents(): CodeDocuments | undefined {
        return this.bound;
    }

    public get active(): CodeDocument | undefined {
        const active = this.bound?.active;
        return active?.isLoaded === true ? active : undefined;
    }

    public bind(workspaceOrNone: EditorWorkspace | undefined): void {
        if (workspaceOrNone !== this.workspace) {
            this.release();
            this.workspace = workspaceOrNone;
            this.session = workspaceOrNone?.session;
            if (workspaceOrNone === undefined) return;
            this.bound = new CodeDocuments({
                fileVersions: workspaceOrNone.fileVersions,
                prompts: workspaceOrNone.prompts,
                files: () => workspaceOrNone.session.files,
                notice: (level, text) => workspaceOrNone.notice(level, text),
            });
            this.bound.report(this.problemLines);
            return;
        }
        if (workspaceOrNone === undefined || workspaceOrNone.session === this.session) return;
        this.session = workspaceOrNone.session;
        this.bound?.rebind();
    }

    public open(path: string): void {
        void this.opened(path);
    }

    public openAt(place: CodeFilePlace): void {
        void this.opened(place.path).then(document => document?.goTo(place));
    }

    public show(path: string): void {
        this.bound?.activate(path);
        this.reveal();
    }

    public async close(path: string): Promise<void> {
        await this.bound?.close(path);
        if (this.bound?.active === undefined) this.focused = false;
    }

    public report(problemLines: readonly string[]): void {
        this.problemLines = problemLines;
        this.bound?.report(problemLines);
    }

    public showFirstProblem(): void {
        if (this.problemShown || this.bound === undefined) return;
        this.problemShown = true;
        const [problem] = this.problemLines.flatMap(line => codeProblemOf(line) ?? []);
        if (problem !== undefined) this.openAt(problem);
    }

    public dispose(): void {
        this.release();
        this.workspace = undefined;
        this.session = undefined;
        this.problemLines = NO_PROBLEMS;
    }

    private async opened(path: string): Promise<CodeDocument | undefined> {
        if (this.bound === undefined) return undefined;
        this.reveal();
        try {
            const document = await this.bound.open(path);
            if (document.problem === undefined) return document;
            this.workspace?.notice("error", `${path} did not open: ${document.problem}`);
            await this.bound?.close(path);
        } catch (error) {
            this.workspace?.notice("error", `${path} did not open: ${errorText(error)}`);
        }
        return undefined;
    }

    private reveal(): void {
        this.revealing = true;
        this.focusing = "text";
    }

    private release(): void {
        this.bound?.dispose();
        this.bound = undefined;
        this.focused = false;
        this.revealing = false;
        this.focusing = undefined;
        this.finding = false;
        this.repaired = false;
        this.problemShown = false;
    }
}
