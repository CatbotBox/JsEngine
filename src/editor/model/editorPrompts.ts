import type {SchemaFieldAnswer, SchemaFieldOptions} from "./schemaFieldPrompt";

export interface TextPromptOptions {
    readonly title: string;
    readonly label: string;
    readonly initialValue: string;
    readonly confirmText: string;
    readonly validate?: (value: string) => string | undefined;
}

export interface ChoiceOption<T> {
    readonly label: string;
    readonly value: T;
    readonly primary?: boolean;
}

export interface ChoiceList {
    readonly heading: string;
    readonly lines: readonly string[];
}

export interface ChoiceOptions<T> {
    readonly title: string;
    readonly message: string;
    readonly list?: ChoiceList;
    readonly choices: readonly ChoiceOption<T>[];
    readonly dismissText?: string;
}

export interface SavePathOptions {
    readonly title: string;
    readonly folders: readonly string[];
    readonly folder: string;
    readonly name: string;
    readonly extension: string;
    readonly rootLabel: string;
    readonly confirmText: string;
    readonly validate?: (folder: string, name: string) => string | undefined;
}

export interface ChosenSavePath {
    readonly folder: string;
    readonly name: string;
}

export interface EditorPrompts {
    askForText(options: TextPromptOptions): Promise<string | undefined>;

    askForSavePath(options: SavePathOptions): Promise<ChosenSavePath | undefined>;

    askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined>;

    askForSchemaField(options: SchemaFieldOptions): Promise<SchemaFieldAnswer | undefined>;
}
