import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "../../model/editorPrompts";
import type {SchemaFieldAnswer, SchemaFieldOptions} from "../../model/schemaFieldPrompt";

export interface PendingTextPrompt {
    readonly options: TextPromptOptions;

    answer(value: string | undefined): void;
}

export interface PendingSavePathPrompt {
    readonly options: SavePathOptions;

    answer(value: ChosenSavePath | undefined): void;
}

export interface PendingChoicePrompt {
    readonly options: ChoiceOptions<unknown>;

    answer(value: unknown): void;
}

export interface PendingSchemaFieldPrompt {
    readonly options: SchemaFieldOptions;

    answer(value: SchemaFieldAnswer | undefined): void;
}

export class EditorAppPrompts implements EditorPrompts {
    public readonly pending: PendingTextPrompt[] = [];
    public readonly pendingSavePaths: PendingSavePathPrompt[] = [];
    public readonly pendingChoices: PendingChoicePrompt[] = [];
    public readonly pendingSchemaFields: PendingSchemaFieldPrompt[] = [];

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        return new Promise(resolve => this.pending.push({options, answer: resolve}));
    }

    public askForSavePath(options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        return new Promise(resolve => this.pendingSavePaths.push({options, answer: resolve}));
    }

    public askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        return new Promise(resolve => this.pendingChoices.push({options, answer: value => resolve(value as T | undefined)}));
    }

    public askForSchemaField(options: SchemaFieldOptions): Promise<SchemaFieldAnswer | undefined> {
        return new Promise(resolve => this.pendingSchemaFields.push({options, answer: resolve}));
    }
}
