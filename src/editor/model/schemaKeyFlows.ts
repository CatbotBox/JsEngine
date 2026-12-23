import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorPrompts} from "./editorPrompts";
import {addSchemaKey, removeSchemaKey, renameSchemaKey, retypeSchemaKey} from "./schemaEdits";
import type {SchemaEdit} from "./schemaEdits";
import type {SchemaKeyAnswer} from "./schemaKeyPrompt";
import type {SchemaRow} from "./schemaRows";
import {inlineStructOf, schemaKeyPathText, structAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {choiceOfSpelling, spellingOfChoice} from "./schemaTypeChoices";
import type {SchemaTypeChoice} from "./schemaTypeChoices";
import {schemaTypeOptions} from "./schemaTypeOptions";
import {schemaKeyProblem, schemaTypeProblem} from "./schemaTypeProblems";
import type {SchemaTypeContext} from "./schemaTypeProblems";

export interface SchemaAuthoringServices {
    readonly prompts: EditorPrompts;

    typeContext(types: SceneJsonObject): SchemaTypeContext;

    engineEnumNames(types: SceneJsonObject): readonly string[];

    apply(label: string, edit: SchemaEdit): Promise<void>;
}

export interface AddedKey {
    readonly key: string;
    readonly spelling: SceneJsonValue;
}

const NO_KEYS: readonly string[] = [];
const NEW_KEY_NAME = "";

function namesOf(choice: SchemaTypeChoice | undefined): readonly string[] {
    return choice?.base.kind === "named" ? [choice.base.name] : [];
}

export class SchemaKeyFlows {
    public constructor(private readonly services: SchemaAuthoringServices) {
    }

    public async addKey(document: SchemaDocument, at: SchemaStructPath): Promise<void> {
        const added = await this.askForKey(document, `Add a key to ${schemaKeyPathText(at)}`, Object.keys(structAt(document, at)));
        if (added === undefined) return;
        await this.services.apply(`Add ${schemaKeyPathText(at, added.key)}`, addSchemaKey(at, added.key, added.spelling, this.services.typeContext(document.types).engineEnumMembers));
    }

    public async renameKey(document: SchemaDocument, row: SchemaRow): Promise<void> {
        const keys = Object.keys(structAt(document, row.at));
        const name = await this.services.prompts.askForText({
            title: `Rename ${row.keyPath}`,
            label: "New key name",
            initialValue: row.key,
            confirmText: "Rename",
            validate: value => value.trim() === row.key ? undefined : schemaKeyProblem(value.trim(), keys),
        });
        if (name === undefined || name.trim() === row.key) return;
        await this.services.apply(`Rename ${row.keyPath}`, renameSchemaKey(row.at, row.key, name.trim()));
    }

    public async retypeKey(document: SchemaDocument, row: SchemaRow): Promise<void> {
        const answer = await this.askForType(document, `Change the type of ${row.keyPath}`, undefined, choiceOfSpelling(row.spelling));
        if (answer === undefined) return;
        const spelling = await this.completedSpelling(document, answer.choice, row.key, inlineStructOf(row.spelling));
        if (spelling === undefined) return;
        await this.services.apply(`Retype ${row.keyPath}`, retypeSchemaKey(row.at, row.key, spelling, this.services.typeContext(document.types).engineEnumMembers));
    }

    public async removeKey(row: SchemaRow): Promise<void> {
        await this.services.apply(`Remove ${row.keyPath}`, removeSchemaKey(row.at, row.key));
    }

    public async askForKey(document: SchemaDocument, title: string, existingKeys: readonly string[]): Promise<AddedKey | undefined> {
        const answer = await this.askForType(document, title, existingKeys, undefined);
        if (answer === undefined) return undefined;
        const spelling = await this.completedSpelling(document, answer.choice, answer.key, undefined);
        return spelling === undefined ? undefined : {key: answer.key, spelling};
    }

    private askForType(document: SchemaDocument, title: string, existingKeysOrRetype: readonly string[] | undefined, initialChoice: SchemaTypeChoice | undefined): Promise<SchemaKeyAnswer | undefined> {
        const context = this.services.typeContext(document.types);
        const engineEnums = new Set([...this.services.engineEnumNames(document.types), ...namesOf(initialChoice)].filter(name => document.types[name] === undefined));
        const keyName = existingKeysOrRetype === undefined ? undefined : {initial: NEW_KEY_NAME, problem: (key: string) => schemaKeyProblem(key, existingKeysOrRetype)};
        return this.services.prompts.askForSchemaKey({
            title,
            confirmText: keyName === undefined ? "Change" : "Add",
            keyName,
            typeOptions: schemaTypeOptions(document.types, [...context.assetTypes].sort(), [...engineEnums].sort()),
            initialChoice,
            problem: choice => schemaTypeProblem(choice, context),
        });
    }

    private async completedSpelling(document: SchemaDocument, choice: SchemaTypeChoice, owner: string, keptMembers: SceneJsonObject | undefined): Promise<SceneJsonValue | undefined> {
        if (choice.base.kind !== "struct") return spellingOfChoice(choice);
        if (keptMembers !== undefined) return spellingOfChoice(choice, keptMembers);
        const first = await this.askForKey(document, `First key of ${owner}`, NO_KEYS);
        return first === undefined ? undefined : spellingOfChoice(choice, {[first.key]: first.spelling});
    }
}
