import type {Entity} from "@jsengine/engine/core";
import {UiDropdown, UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import type {ChosenSavePath} from "../../model/editorPrompts";
import {savePathAnswerOf, savePathFolderAt} from "../../model/savePathAnswers";
import {showText} from "./dialogTree";
import type {EditorAppPrompts, PendingSavePathPrompt} from "./editorAppPrompts";
import {EditorAppPromptSystem} from "./promptSystem";
import {spawnSavePathPromptModal} from "./savePathPromptModal";
import type {SavePathPromptModal} from "./savePathPromptModal";
import {enteredWithKey} from "./textFieldEntry";

const NO_ANSWER = undefined;

export class EditorAppSavePathPromptSystem extends EditorAppPromptSystem<ChosenSavePath, PendingSavePathPrompt, SavePathPromptModal> {
    protected queueOf(prompts: EditorAppPrompts): PendingSavePathPrompt[] {
        return prompts.pendingSavePaths;
    }

    protected spawn(prompt: PendingSavePathPrompt): SavePathPromptModal {
        return spawnSavePathPromptModal(this.world, prompt.options);
    }

    protected firstFocusOf(modal: SavePathPromptModal): Entity {
        return modal.name;
    }

    protected follow(prompt: PendingSavePathPrompt, modal: SavePathPromptModal, events: UiEvents): void {
        if (enteredWithKey(events, modal.name) || events.clicked(modal.confirm)) this.accept(prompt, modal);
        else if (events.clicked(modal.cancel)) this.close(NO_ANSWER);
    }

    private accept(prompt: PendingSavePathPrompt, modal: SavePathPromptModal): void {
        const entityManager = this.entityManager;
        const options = prompt.options;
        const folderIndex = entityManager.getComponent<UiDropdown>(modal.folder, UiDropdown)?.selected;
        const folder = folderIndex === undefined ? options.folder : savePathFolderAt(options, folderIndex);
        const name = entityManager.getComponent<UiTextField>(modal.name, UiTextField)?.text ?? options.name;
        const answer = savePathAnswerOf(options, folder, name);
        if (answer.kind === "chosen") this.close(answer.chosen);
        else showText(this.world, modal.problem, answer.problem);
    }
}
