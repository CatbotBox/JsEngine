import type {Entity} from "@jsengine/engine/core";
import {UiPicker, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {takesMembers} from "../../model/schemaAuthoring";
import {initialSchemaKeyForm, schemaKeyFormResultOf} from "../../model/schemaKeyPrompt";
import type {SchemaKeyAnswer, SchemaKeyForm} from "../../model/schemaKeyPrompt";
import type {SchemaTypeOption} from "../../model/schemaTypeOptions";
import {showText} from "./dialogTree";
import type {EditorAppPrompts, PendingSchemaKeyPrompt} from "./editorAppPrompts";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppPromptSystem} from "./promptSystem";
import {spawnSchemaKeyPromptModal} from "./schemaKeyPromptModal";
import type {SchemaKeyPromptModal} from "./schemaKeyPromptModal";
import {showIf} from "./shownEntities";
import {enteredWithKey} from "./textFieldEntry";

const NO_ANSWER = undefined;

export class EditorAppSchemaKeyPromptSystem extends EditorAppPromptSystem<SchemaKeyAnswer, PendingSchemaKeyPrompt, SchemaKeyPromptModal> {
    protected queueOf(prompts: EditorAppPrompts): PendingSchemaKeyPrompt[] {
        return prompts.pendingSchemaKeys;
    }

    protected spawn(prompt: PendingSchemaKeyPrompt): SchemaKeyPromptModal {
        return spawnSchemaKeyPromptModal(this.world, prompt.options);
    }

    protected firstFocusOf(modal: SchemaKeyPromptModal): Entity {
        return modal.keyNameOrNone ?? modal.type;
    }

    protected follow(prompt: PendingSchemaKeyPrompt, modal: SchemaKeyPromptModal, events: UiEvents): void {
        const option = this.chosenOptionOf(prompt, modal);
        showText(this.world, modal.type, option.label);
        showIf(this.world, modal.membersRow, takesMembers(option));
        const submitted = enteredWithKey(events, modal.members) || (modal.keyNameOrNone !== undefined && enteredWithKey(events, modal.keyNameOrNone));
        if (submitted || events.clicked(modal.confirm)) this.accept(prompt, modal);
        else if (events.clicked(modal.cancel)) this.close(NO_ANSWER);
    }

    private chosenOptionOf(prompt: PendingSchemaKeyPrompt, modal: SchemaKeyPromptModal): SchemaTypeOption {
        const chosen = widgetOf(this.world, modal.type, UiPicker)?.chosen;
        const option = chosen === undefined ? undefined : prompt.options.typeOptions[chosen];
        return option ?? initialSchemaKeyForm(prompt.options).option;
    }

    private formOf(prompt: PendingSchemaKeyPrompt, modal: SchemaKeyPromptModal): SchemaKeyForm {
        const initial = initialSchemaKeyForm(prompt.options);
        const textOf = (field: Entity | undefined): string | undefined => field === undefined ? undefined : widgetOf(this.world, field, UiTextField)?.text;
        return {
            keyName: textOf(modal.keyNameOrNone) ?? initial.keyName,
            option: this.chosenOptionOf(prompt, modal),
            members: textOf(modal.members) ?? initial.members,
            nullable: widgetOf(this.world, modal.nullable, UiToggle)?.on ?? initial.nullable,
            list: widgetOf(this.world, modal.list, UiToggle)?.on ?? initial.list,
        };
    }

    private accept(prompt: PendingSchemaKeyPrompt, modal: SchemaKeyPromptModal): void {
        const result = schemaKeyFormResultOf(prompt.options, this.formOf(prompt, modal));
        if (result.kind === "chosen") this.close(result.answer);
        else showText(this.world, modal.problem, result.problem);
    }
}
