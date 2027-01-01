import type {SceneJsonValue} from "../../engine/scene";
import type {SchemaAuthoringServices, SchemaFieldFlows} from "./schemaFieldFlows";
import type {SchemaDocument} from "./schemaStructs";
import {baseText} from "./schemaTypeChoices";
import {enumMembersTextProblem, typesEntryNameProblem} from "./schemaTypeProblems";
import {addTypesEntry, removeTypesEntry} from "./schemaTypesEdits";

type TypesEntryKind = "struct" | "enum";

const NO_FIELDS: readonly string[] = [];
const EMPTY_TEXT = "";

export class SchemaTypesFlows {
    public constructor(private readonly services: SchemaAuthoringServices, private readonly fields: SchemaFieldFlows) {
    }

    public async addEntry(document: SchemaDocument): Promise<void> {
        const prompts = this.services.prompts;
        const name = await prompts.askForText({
            title: "Add a types entry",
            label: "Type name",
            initialValue: EMPTY_TEXT,
            confirmText: "Next",
            validate: value => typesEntryNameProblem(value.trim(), document.types, document.type),
        });
        if (name === undefined) return;
        const trimmed = name.trim();
        const kind = await prompts.askForChoice<TypesEntryKind>({
            title: `New type ${trimmed}`,
            message: "A struct groups fields under one name; an enum lists named values.",
            choices: [{label: "Struct", value: "struct", primary: true}, {label: "Enum", value: "enum"}],
        });
        if (kind === undefined) return;
        const definition = kind === "struct" ? await this.firstFieldStruct(document, trimmed) : await this.enumDefinition(trimmed);
        if (definition === undefined) return;
        await this.services.apply(`Add types.${trimmed}`, addTypesEntry(trimmed, definition));
    }

    public async removeEntry(name: string): Promise<void> {
        await this.services.apply(`Remove types.${name}`, removeTypesEntry(name));
    }

    private async firstFieldStruct(document: SchemaDocument, name: string): Promise<SceneJsonValue | undefined> {
        const first = await this.fields.askForField(document, `First field of ${name}`, NO_FIELDS);
        return first === undefined ? undefined : {[first.key]: first.spelling};
    }

    private async enumDefinition(name: string): Promise<SceneJsonValue | undefined> {
        const members = await this.services.prompts.askForText({
            title: `Members of ${name}`,
            label: "Members, such as a|b|c or Name=value|…",
            initialValue: EMPTY_TEXT,
            confirmText: "Add",
            validate: value => enumMembersTextProblem(value),
        });
        return members === undefined ? undefined : baseText({kind: "enum", members: members.trim()});
    }
}
