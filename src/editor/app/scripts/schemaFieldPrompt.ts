import type {Entity} from "@jsengine/engine/core";
import {UiPicker, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {takesMembers} from "../../model/schemaAuthoring";
import {initialSchemaFieldForm, schemaFieldFormResultOf} from "../../model/schemaFieldPrompt";
import type {SchemaFieldAnswer, SchemaFieldForm} from "../../model/schemaFieldPrompt";
import type {SchemaTypeOption} from "../../model/schemaTypeOptions";
import {showText} from "./dialogTree";
import type {EditorAppPrompts, PendingSchemaFieldPrompt} from "./editorAppPrompts";
import {widgetOf} from "./inspectorDrawer";
import {EditorAppPromptSystem} from "./promptSystem";
import {spawnSchemaFieldPromptModal} from "./schemaFieldPromptModal";
import type {SchemaFieldPromptModal} from "./schemaFieldPromptModal";
import {showIf} from "./shownEntities";
import {enteredWithKey} from "./textFieldEntry";

const NO_ANSWER = undefined;

export class EditorAppSchemaFieldPromptSystem extends EditorAppPromptSystem<SchemaFieldAnswer, PendingSchemaFieldPrompt, SchemaFieldPromptModal> {
    protected queueOf(prompts: EditorAppPrompts): PendingSchemaFieldPrompt[] {
        return prompts.pendingSchemaFields;
    }

    protected spawn(prompt: PendingSchemaFieldPrompt): SchemaFieldPromptModal {
        return spawnSchemaFieldPromptModal(this.world, prompt.options);
    }

    protected firstFocusOf(modal: SchemaFieldPromptModal): Entity {
        return modal.fieldNameOrNone ?? modal.type;
    }

    protected follow(prompt: PendingSchemaFieldPrompt, modal: SchemaFieldPromptModal, events: UiEvents): void {
        const option = this.chosenOptionOf(prompt, modal);
        showText(this.world, modal.type, option.label);
        showIf(this.world, modal.membersRow, takesMembers(option));
        const submitted = enteredWithKey(events, modal.members) || (modal.fieldNameOrNone !== undefined && enteredWithKey(events, modal.fieldNameOrNone));
        if (submitted || events.clicked(modal.confirm)) this.accept(prompt, modal);
        else if (events.clicked(modal.cancel)) this.close(NO_ANSWER);
    }

    private chosenOptionOf(prompt: PendingSchemaFieldPrompt, modal: SchemaFieldPromptModal): SchemaTypeOption {
        const chosen = widgetOf(this.world, modal.type, UiPicker)?.chosen;
        const option = chosen === undefined ? undefined : prompt.options.typeOptions[chosen];
        return option ?? initialSchemaFieldForm(prompt.options).option;
    }

    private formOf(prompt: PendingSchemaFieldPrompt, modal: SchemaFieldPromptModal): SchemaFieldForm {
        const initial = initialSchemaFieldForm(prompt.options);
        const textOf = (field: Entity | undefined): string | undefined => field === undefined ? undefined : widgetOf(this.world, field, UiTextField)?.text;
        return {
            fieldName: textOf(modal.fieldNameOrNone) ?? initial.fieldName,
            option: this.chosenOptionOf(prompt, modal),
            members: textOf(modal.members) ?? initial.members,
            nullable: widgetOf(this.world, modal.nullable, UiToggle)?.on ?? initial.nullable,
            list: widgetOf(this.world, modal.list, UiToggle)?.on ?? initial.list,
        };
    }

    private accept(prompt: PendingSchemaFieldPrompt, modal: SchemaFieldPromptModal): void {
        const result = schemaFieldFormResultOf(prompt.options, this.formOf(prompt, modal));
        if (result.kind === "chosen") this.close(result.answer);
        else showText(this.world, modal.problem, result.problem);
    }
}
