import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "../../model/editorPrompts";

export interface PendingTextPrompt {
    readonly options: TextPromptOptions;

    answer(value: string | undefined): void;
}

export const SAVE_PATH_PROMPT_UNAVAILABLE = "Choosing a save path is not available in the editor app yet; use the editor page (jsengine edit) for it";
export const CHOICE_PROMPT_UNAVAILABLE = "Choice dialogs are not available in the editor app yet; use the editor page (jsengine edit) for it";

export class EditorAppPrompts implements EditorPrompts {
    public readonly pending: PendingTextPrompt[] = [];

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        return new Promise(resolve => this.pending.push({options, answer: resolve}));
    }

    public askForSavePath(_options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        return Promise.reject(new Error(SAVE_PATH_PROMPT_UNAVAILABLE));
    }

    public askForChoice<T>(_options: ChoiceOptions<T>): Promise<T | undefined> {
        return Promise.reject(new Error(CHOICE_PROMPT_UNAVAILABLE));
    }
}
