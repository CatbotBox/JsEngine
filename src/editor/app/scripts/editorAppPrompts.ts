import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "../../model/editorPrompts";

export interface PendingTextPrompt {
    readonly options: TextPromptOptions;

    answer(value: string | undefined): void;
}

export interface PendingChoicePrompt {
    readonly options: ChoiceOptions<unknown>;

    answer(value: unknown): void;
}

export const SAVE_PATH_PROMPT_UNAVAILABLE = "Choosing a save path is not available in the editor app yet; use the editor page (jsengine edit) for it";

export class EditorAppPrompts implements EditorPrompts {
    public readonly pending: PendingTextPrompt[] = [];
    public readonly pendingChoices: PendingChoicePrompt[] = [];

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        return new Promise(resolve => this.pending.push({options, answer: resolve}));
    }

    public askForSavePath(_options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        return Promise.reject(new Error(SAVE_PATH_PROMPT_UNAVAILABLE));
    }

    public askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        return new Promise(resolve => this.pendingChoices.push({options, answer: value => resolve(value as T | undefined)}));
    }
}
