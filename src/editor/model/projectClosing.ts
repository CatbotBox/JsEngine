import type {ChoiceOption, EditorPrompts} from "./editorPrompts";

export const UNSAVED_CHANGES_PROMPT = "A scene, a data asset or the project settings have unsaved changes.";
export const CLOSE_PROJECT_PROMPT_TITLE = "Close Project";
export const NO_PROJECT_OPEN_REASON = "No project is open";

type CloseChoice = "save" | "discard";

const CLOSE_CHOICES: readonly ChoiceOption<CloseChoice>[] = [
    {label: "Save and Close", value: "save", primary: true},
    {label: "Close Without Saving", value: "discard"},
];

export interface UnsavedDocuments {
    readonly dirty: boolean;

    save(): Promise<void>;
}

export async function confirmClosingProject(prompts: EditorPrompts, documents: UnsavedDocuments): Promise<boolean> {
    if (!documents.dirty) return true;
    const choice = await prompts.askForChoice<CloseChoice>({title: CLOSE_PROJECT_PROMPT_TITLE, message: UNSAVED_CHANGES_PROMPT, choices: CLOSE_CHOICES});
    if (choice === undefined) return false;
    if (choice === "discard") return true;
    await documents.save();
    return !documents.dirty;
}
