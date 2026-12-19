import {resolve} from "path";
import {DEFAULT_NEW_PROJECT_TEMPLATE, NEW_PROJECT_TEMPLATE_LABELS, NEW_PROJECT_TEMPLATES} from "../../editor/project/newProjectTemplates";
import type {NewProjectTemplate} from "../../editor/project/newProjectTemplates";
import {EXIT_SUCCESS, parseArguments, usageError} from "../cliArguments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import type {ReportLine} from "../generate/generatedFilesReport";
import {projectResolvesEngine} from "../generate/projectSources";
import {defaultProjectName, writeNewProject} from "../newProject/newProjectFolder";
import {linkProject} from "../projectPackage";
import type {CommandResult} from "./command";

const OPTIONS = {
    name: {kind: "value"},
    template: {kind: "value", values: NEW_PROJECT_TEMPLATES},
} as const;

const FOLDER_ARGUMENT_COUNT = 1;
const SKIP_UP_TO_DATE_LINES: ReportLine = () => undefined;

function folderArgument(positionals: readonly string[]): string {
    if (positionals.length === FOLDER_ARGUMENT_COUNT) return positionals[0];
    if (positionals.length === 0) throw usageError("jsengine new needs the new project's folder, e.g. jsengine new my-game");
    throw usageError(`jsengine new takes one folder; got ${positionals.map(positional => `"${positional}"`).join(", ")} (quote a path with spaces)`);
}

export async function newCommand(args: readonly string[]): Promise<CommandResult> {
    const {positionals, options} = parseArguments("new", args, OPTIONS);
    const given = folderArgument(positionals);
    const folder = resolve(given);
    const template = (options.value("template") ?? DEFAULT_NEW_PROJECT_TEMPLATE) as NewProjectTemplate;
    const name = options.value("name") ?? defaultProjectName(folder);
    writeNewProject({folder: given, name, template});
    if (!projectResolvesEngine(folder)) await linkProject(folder);
    reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate", SKIP_UP_TO_DATE_LINES);
    console.log(`created ${name.trim()} in ${given} from the ${NEW_PROJECT_TEMPLATE_LABELS[template]} template`);
    console.log(`run it with jsengine run --project ${given}, or edit it with jsengine edit --app --project ${given}`);
    return EXIT_SUCCESS;
}
