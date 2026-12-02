import type {SceneJsonValue} from "../../engine/scene";
import type {SchemaDocument} from "../model/schemaStructs";
import {baseText} from "../model/schemaTypeChoices";
import {enumMembersTextProblem, typesEntryNameProblem} from "../model/schemaTypeProblems";
import {addTypesEntry, removeTypesEntry} from "../model/schemaTypesEdits";
import {askForChoice, askForText} from "./dialogs";
import type {SchemaAuthoringServices, SchemaKeyFlows} from "./schemaKeyFlows";

type TypesEntryKind = "struct" | "enum";

const NO_KEYS: readonly string[] = [];
const EMPTY_TEXT = "";

export class SchemaTypesFlows {
    public constructor(private readonly services: SchemaAuthoringServices, private readonly keys: SchemaKeyFlows) {
    }

    public async addEntry(document: SchemaDocument): Promise<void> {
        const page = this.services.page;
        const name = await askForText(page, {
            title: "Add a types entry",
            label: "Type name",
            initialValue: EMPTY_TEXT,
            confirmText: "Next",
            validate: value => typesEntryNameProblem(value.trim(), document.types, document.type),
        });
        if (name === undefined) return;
        const trimmed = name.trim();
        const kind = await askForChoice<TypesEntryKind>(page, {
            title: `New type ${trimmed}`,
            message: "A struct groups keys under one name; an enum lists named values.",
            choices: [{label: "Struct", value: "struct", primary: true}, {label: "Enum", value: "enum"}],
        });
        if (kind === undefined) return;
        const definition = kind === "struct" ? await this.firstKeyStruct(document, trimmed) : await this.enumDefinition(trimmed);
        if (definition === undefined) return;
        await this.services.apply(`Add types.${trimmed}`, addTypesEntry(trimmed, definition));
    }

    public async removeEntry(name: string): Promise<void> {
        await this.services.apply(`Remove types.${name}`, removeTypesEntry(name));
    }

    private async firstKeyStruct(document: SchemaDocument, name: string): Promise<SceneJsonValue | undefined> {
        const first = await this.keys.askForKey(document, `First key of ${name}`, NO_KEYS);
        return first === undefined ? undefined : {[first.key]: first.spelling};
    }

    private async enumDefinition(name: string): Promise<SceneJsonValue | undefined> {
        const members = await askForText(this.services.page, {
            title: `Members of ${name}`,
            label: "Members, such as a|b|c or Name=value|…",
            initialValue: EMPTY_TEXT,
            confirmText: "Add",
            validate: value => enumMembersTextProblem(value),
        });
        return members === undefined ? undefined : baseText({kind: "enum", members: members.trim()});
    }
}
