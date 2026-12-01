import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "./editorPrompts";
import type {EditorStorage} from "./editorStorage";
import type {EditorWorkspaceServices} from "./editorWorkspace";

export class MemoryEditorStorage implements EditorStorage {
    public readonly values = new Map<string, string>();

    public read(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    public write(key: string, value: string): void {
        this.values.set(key, value);
    }
}

export class RecordingEditorPrompts implements EditorPrompts {
    public readonly askedTitles: string[] = [];
    public textAnswer: string | undefined;

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        this.askedTitles.push(options.title);
        return Promise.resolve(this.textAnswer);
    }

    public askForSavePath(options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        this.askedTitles.push(options.title);
        return Promise.resolve(undefined);
    }

    public askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        this.askedTitles.push(options.title);
        return Promise.resolve(undefined);
    }
}

export function noPreviewAudioContext(): undefined {
    return undefined;
}

export function memoryWorkspaceServices(): EditorWorkspaceServices {
    return {storage: new MemoryEditorStorage(), prompts: new RecordingEditorPrompts(), createPreviewAudioContext: noPreviewAudioContext};
}
