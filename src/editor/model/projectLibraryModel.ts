import {errorText} from "../../engine/debugging/errorText";
import {oneLineText} from "../../engine/project/oneLineText";
import {MAX_PROJECT_NAME_CHARACTERS} from "../../engine/project/projectManifest";
import type {ExampleProject} from "../project/inPageProjects";
import {ProjectOrigin, StorageTrouble} from "../project/projectLibraryApi";
import type {LibraryProject, LibraryStorage, ProjectLibrary} from "../project/projectLibraryApi";
import type {ProjectLibraryClient} from "../project/projectLibraryClient";
import {PROJECT_ZIP_ENDING} from "../project/projectZip";
import type {ChoiceOption, EditorPrompts} from "./editorPrompts";
import type {LibraryLeftovers} from "./libraryLeftovers";
import {newProjectFolderName, typedNameProblem} from "./newProjectForm";
import {LOOK_ONLY_TEXT, NO_PROTECTION_REFUSAL, NO_PROTECTION_TEXT, NO_PROTECTION_TITLE, RUN_CODE_QUESTION, RUN_CODE_TEXT, RUN_CODE_TITLE} from "./projectLibraryTexts";

export interface HostFileAccess {
    readonly offered: boolean;
    pick(endings: readonly string[]): Promise<{readonly name: string, readonly bytes: Uint8Array} | undefined>;
    save(name: string, bytes: Uint8Array): Promise<void>;
    keepStorage(): Promise<boolean>;
}

export interface ProjectLibraryPlace {
    readonly client: ProjectLibraryClient;
    readonly examples: readonly ExampleProject[];
    readonly onPhone: boolean;
    readonly files: HostFileAccess;
    readonly prompts: EditorPrompts;
    readonly leftovers: Pick<LibraryLeftovers, "noted">;
    readonly isProtected: () => Promise<boolean>;
}

export const PROJECT_NAME_NEEDED = "Type a name for the project first";

const MAX_FILE_NAME_CHARACTERS = 80;
const NO_PROJECTS: readonly LibraryProject[] = [];
const RUN = "run", LOOK = "look", DELETE = "delete", EXPORT_FIRST = "export";

export function projectZipName(name: string): string {
    return newProjectFolderName(name) + PROJECT_ZIP_ENDING;
}

export async function agreedToCode(prompts: EditorPrompts, isProtected: () => Promise<boolean>): Promise<"run" | "look" | undefined> {
    const look: ChoiceOption<"run" | "look"> = {label: LOOK_ONLY_TEXT, value: LOOK, primary: true};
    if (!await isProtected()) return await prompts.askForChoice<"run" | "look">({title: NO_PROTECTION_TITLE, message: NO_PROTECTION_TEXT, choices: [look]});
    return await prompts.askForChoice<"run" | "look">({title: RUN_CODE_TITLE, message: RUN_CODE_QUESTION, choices: [{label: RUN_CODE_TEXT, value: RUN}, look]});
}

export async function projectRefusal({origin, mayRun}: LibraryProject, isProtected: () => Promise<boolean>): Promise<string | undefined> {
    return origin === ProjectOrigin.SomebodyElse && mayRun && !await isProtected() ? NO_PROTECTION_REFUSAL : undefined;
}

export class ProjectLibraryModel {
    public readonly examples: readonly ExampleProject[];
    public readonly onPhone: boolean;
    private library: ProjectLibrary | undefined;
    private shownProblem: string | undefined;
    private workingOn: string | undefined;
    private askedToKeep = false;

    public constructor(private readonly place: ProjectLibraryPlace) {
        this.examples = place.examples;
        this.onPhone = place.onPhone;
    }

    public get projects(): readonly LibraryProject[] {
        return this.library?.projects ?? NO_PROJECTS;
    }

    public get storage(): LibraryStorage | undefined {
        return this.library?.storage;
    }

    public get problem(): string | undefined {
        return this.shownProblem;
    }

    public get busy(): string | undefined {
        return this.workingOn;
    }

    public readonly isProtected = (): Promise<boolean> => this.place.isProtected();

    public async refresh(): Promise<void> {
        const forgetAllBut = await this.place.leftovers.noted().catch(() => undefined), {projects, storage} = await this.place.client.library();
        this.library = {projects: projects.map(project => ({...project, name: oneLineText(project.name, MAX_PROJECT_NAME_CHARACTERS)})), storage};
        if (storage.trouble !== StorageTrouble.Refused) await forgetAllBut?.(projects.map(({id}) => id)).catch(() => undefined);
    }

    public copyExample(example: ExampleProject): Promise<LibraryProject | undefined> {
        return this.working(`Copying ${example.title}…`, () => this.place.client.copyExample(example.name));
    }

    public async rename(project: LibraryProject): Promise<void> {
        const name = await this.place.prompts.askForText({title: "Rename Project", label: "Name", initialValue: project.name, confirmText: "Rename", validate: value => typedNameProblem(value, PROJECT_NAME_NEEDED)});
        if (name !== undefined && name.trim() !== project.name) await this.working(`Renaming ${project.name}…`, () => this.place.client.rename(project.id, name.trim()));
    }

    public async duplicate(project: LibraryProject): Promise<void> {
        await this.working(`Copying ${project.name}…`, () => this.place.client.copy(project.id));
    }

    public async delete(project: LibraryProject): Promise<void> {
        const kept = project.exportedAtMsOrNull !== null && project.exportedAtMsOrNull >= project.changedAtMs ? "You have exported it since its last change." : "You have not exported it since its last change.";
        const answer = await this.place.prompts.askForChoice<typeof DELETE | typeof EXPORT_FIRST>({
            title: `Delete ${project.name}?`,
            message: `This deletes the project from this browser for good. ${kept}`,
            choices: [{label: "Export It First", value: EXPORT_FIRST, primary: true}, {label: "Delete", value: DELETE}],
        });
        if (answer === EXPORT_FIRST) await this.export(project);
        if (answer === DELETE) await this.working(`Deleting ${project.name}…`, () => this.place.client.delete(project.id));
    }

    public async allowCode(id: string): Promise<void> {
        await this.place.client.allowCode(id);
    }

    public async export(project: LibraryProject): Promise<void> {
        await this.working(`Exporting ${project.name}…`, async () => this.place.files.save(projectZipName(project.name), await this.place.client.zipOf(project.id)));
    }

    public async import(): Promise<LibraryProject | undefined> {
        let imported: LibraryProject | undefined;
        await this.working("Choose a zip with a project…", async () => {
            const file = await this.place.files.pick([PROJECT_ZIP_ENDING]);
            if (file === undefined) return;
            this.workingOn = `Importing ${oneLineText(file.name, MAX_FILE_NAME_CHARACTERS)}…`;
            imported = await this.place.client.import(file.bytes);
        });
        return imported;
    }

    public async askToKeepStorage(): Promise<void> {
        if (this.askedToKeep || this.storage?.keptByBrowser === true || !this.place.files.offered) return;
        this.askedToKeep = true;
        await this.place.files.keepStorage().catch(() => false);
    }

    private async working<Result>(text: string, work: () => Promise<Result>): Promise<Result | undefined> {
        if (this.workingOn !== undefined) return undefined;
        this.workingOn = text;
        this.shownProblem = undefined;
        void this.askToKeepStorage();
        try {
            return await work();
        } catch (error) {
            this.shownProblem = errorText(error);
            return undefined;
        } finally {
            await this.refresh().catch(() => undefined);
            this.workingOn = undefined;
        }
    }
}
