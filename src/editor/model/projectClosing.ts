import type {ChoiceOption, EditorPrompts} from "./editorPrompts";

export const UNSAVED_CHANGES_PROMPT = "A scene, a data asset, a blueprint graph, a code file or the project settings have unsaved changes.";
export const NO_PROJECT_OPEN_REASON = "No project is open";

type LeaveChoice = "save" | "discard";

export interface LeavingPrompt {
    readonly title: string;
    readonly choices: readonly ChoiceOption<LeaveChoice>[];
}

function leavingPrompt(title: string, saveLabel: string, discardLabel: string): LeavingPrompt {
    return {title, choices: [{label: saveLabel, value: "save", primary: true}, {label: discardLabel, value: "discard"}]};
}

export const CLOSING_PROJECT = leavingPrompt("Close Project", "Save and Close", "Close Without Saving");
export const QUITTING = leavingPrompt("Quit", "Save and Quit", "Quit Without Saving");

export interface UnsavedDocuments {
    readonly dirty: boolean;

    save(): Promise<void>;
}

export async function confirmLeavingUnsavedDocuments(prompts: EditorPrompts, documents: UnsavedDocuments, leaving: LeavingPrompt): Promise<boolean> {
    if (!documents.dirty) return true;
    const choice = await prompts.askForChoice<LeaveChoice>({title: leaving.title, message: UNSAVED_CHANGES_PROMPT, choices: leaving.choices});
    if (choice === undefined) return false;
    if (choice === "discard") return true;
    await documents.save();
    return !documents.dirty;
}
