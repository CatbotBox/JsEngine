import {noPreviewAudioContext} from "./audioClipPreview";
import type {ChoiceOptions, ChosenSavePath, EditorPrompts, SavePathOptions, TextPromptOptions} from "./editorPrompts";
import type {EditorWorkspaceServices} from "./editorWorkspace";
import {MemoryEditorStorage} from "./memoryEditorStorage";

export class RecordingEditorPrompts implements EditorPrompts {
    public readonly askedTitles: string[] = [];
    public readonly askedTexts: TextPromptOptions[] = [];
    public textAnswer: string | undefined;
    public choiceAnswer: unknown = undefined;

    public askForText(options: TextPromptOptions): Promise<string | undefined> {
        this.askedTitles.push(options.title);
        this.askedTexts.push(options);
        return Promise.resolve(this.textAnswer);
    }

    public askForSavePath(options: SavePathOptions): Promise<ChosenSavePath | undefined> {
        this.askedTitles.push(options.title);
        return Promise.resolve(undefined);
    }

    public askForChoice<T>(options: ChoiceOptions<T>): Promise<T | undefined> {
        this.askedTitles.push(options.title);
        return Promise.resolve(this.choiceAnswer as T | undefined);
    }
}

export function memoryWorkspaceServices(): EditorWorkspaceServices {
    return {storage: new MemoryEditorStorage(), prompts: new RecordingEditorPrompts(), createPreviewAudioContext: noPreviewAudioContext};
}
