import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorPrompts} from "./editorPrompts";
import {addSchemaField, removeSchemaField, renameSchemaField, retypeSchemaField} from "./schemaEdits";
import type {SchemaEdit} from "./schemaEdits";
import type {SchemaFieldAnswer} from "./schemaFieldPrompt";
import type {SchemaRow} from "./schemaRows";
import {inlineStructOf, schemaFieldPathText, structAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {choiceOfSpelling, spellingOfChoice} from "./schemaTypeChoices";
import type {SchemaTypeChoice} from "./schemaTypeChoices";
import {schemaTypeOptions} from "./schemaTypeOptions";
import {schemaFieldProblem, schemaTypeProblem} from "./schemaTypeProblems";
import type {SchemaTypeContext} from "./schemaTypeProblems";

export interface SchemaAuthoringServices {
    readonly prompts: EditorPrompts;

    typeContext(types: SceneJsonObject): SchemaTypeContext;

    engineEnumNames(types: SceneJsonObject): readonly string[];

    apply(label: string, edit: SchemaEdit): Promise<void>;
}

export interface AddedField {
    readonly key: string;
    readonly spelling: SceneJsonValue;
}

const NO_FIELDS: readonly string[] = [];
const NEW_FIELD_NAME = "";

function namesOf(choice: SchemaTypeChoice | undefined): readonly string[] {
    return choice?.base.kind === "named" ? [choice.base.name] : [];
}

export class SchemaFieldFlows {
    public constructor(private readonly services: SchemaAuthoringServices) {
    }

    public async addField(document: SchemaDocument, at: SchemaStructPath): Promise<void> {
        const added = await this.askForField(document, `Add a field to ${schemaFieldPathText(at)}`, Object.keys(structAt(document, at)));
        if (added === undefined) return;
        await this.services.apply(`Add ${schemaFieldPathText(at, added.key)}`, addSchemaField(at, added.key, added.spelling, this.services.typeContext(document.types).engineEnumMembers));
    }

    public async renameField(document: SchemaDocument, row: SchemaRow): Promise<void> {
        const existingFields = Object.keys(structAt(document, row.at));
        const name = await this.services.prompts.askForText({
            title: `Rename ${row.fieldPath}`,
            label: "New field name",
            initialValue: row.key,
            confirmText: "Rename",
            validate: value => value.trim() === row.key ? undefined : schemaFieldProblem(value.trim(), existingFields),
        });
        if (name === undefined || name.trim() === row.key) return;
        await this.services.apply(`Rename ${row.fieldPath}`, renameSchemaField(row.at, row.key, name.trim()));
    }

    public async retypeField(document: SchemaDocument, row: SchemaRow): Promise<void> {
        const answer = await this.askForType(document, `Change the type of ${row.fieldPath}`, undefined, choiceOfSpelling(row.spelling));
        if (answer === undefined) return;
        const spelling = await this.completedSpelling(document, answer.choice, row.key, inlineStructOf(row.spelling));
        if (spelling === undefined) return;
        await this.services.apply(`Retype ${row.fieldPath}`, retypeSchemaField(row.at, row.key, spelling, this.services.typeContext(document.types).engineEnumMembers));
    }

    public async removeField(row: SchemaRow): Promise<void> {
        await this.services.apply(`Remove ${row.fieldPath}`, removeSchemaField(row.at, row.key));
    }

    public async askForField(document: SchemaDocument, title: string, existingFields: readonly string[]): Promise<AddedField | undefined> {
        const answer = await this.askForType(document, title, existingFields, undefined);
        if (answer === undefined) return undefined;
        const spelling = await this.completedSpelling(document, answer.choice, answer.key, undefined);
        return spelling === undefined ? undefined : {key: answer.key, spelling};
    }

    private askForType(document: SchemaDocument, title: string, existingFieldsOrRetype: readonly string[] | undefined, initialChoice: SchemaTypeChoice | undefined): Promise<SchemaFieldAnswer | undefined> {
        const context = this.services.typeContext(document.types);
        const engineEnums = new Set([...this.services.engineEnumNames(document.types), ...namesOf(initialChoice)].filter(name => document.types[name] === undefined));
        const fieldName = existingFieldsOrRetype === undefined ? undefined : {initial: NEW_FIELD_NAME, problem: (key: string) => schemaFieldProblem(key, existingFieldsOrRetype)};
        return this.services.prompts.askForSchemaField({
            title,
            confirmText: fieldName === undefined ? "Change" : "Add",
            fieldName,
            typeOptions: schemaTypeOptions(document.types, [...context.assetTypes].sort(), [...engineEnums].sort()),
            initialChoice,
            problem: choice => schemaTypeProblem(choice, context),
        });
    }

    private async completedSpelling(document: SchemaDocument, choice: SchemaTypeChoice, owner: string, keptMembers: SceneJsonObject | undefined): Promise<SceneJsonValue | undefined> {
        if (choice.base.kind !== "struct") return spellingOfChoice(choice);
        if (keptMembers !== undefined) return spellingOfChoice(choice, keptMembers);
        const first = await this.askForField(document, `First field of ${owner}`, NO_FIELDS);
        return first === undefined ? undefined : spellingOfChoice(choice, {[first.key]: first.spelling});
    }
}
