import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {addSchemaKey, removeSchemaKey, renameSchemaKey, retypeSchemaKey} from "../model/schemaEdits";
import type {SchemaEdit} from "../model/schemaEdits";
import type {SchemaRow} from "../model/schemaRows";
import {inlineStructOf, schemaKeyPathText, structAt} from "../model/schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "../model/schemaStructs";
import {choiceOfSpelling, spellingOfChoice} from "../model/schemaTypeChoices";
import type {SchemaTypeChoice} from "../model/schemaTypeChoices";
import {schemaTypeOptions} from "../model/schemaTypeOptions";
import {schemaKeyProblem, schemaTypeProblem} from "../model/schemaTypeProblems";
import type {SchemaTypeContext} from "../model/schemaTypeProblems";
import {askForText} from "./dialogs";
import {askForSchemaKey} from "./schemaKeyDialog";
import type {SchemaKeyAnswer} from "./schemaKeyDialog";

export interface SchemaAuthoringServices {
    readonly page: Document;

    typeContext(types: SceneJsonObject): SchemaTypeContext;

    enumNameSuggestions(types: SceneJsonObject): readonly string[];

    apply(label: string, edit: SchemaEdit): Promise<void>;
}

export interface AddedKey {
    readonly key: string;
    readonly spelling: SceneJsonValue;
}

const NO_KEYS: readonly string[] = [];
const NEW_KEY_NAME = "";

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
        const name = await askForText(this.services.page, {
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
        const keyName = existingKeysOrRetype === undefined ? undefined : {initial: NEW_KEY_NAME, problem: (key: string) => schemaKeyProblem(key, existingKeysOrRetype)};
        return askForSchemaKey(this.services.page, {
            title,
            confirmText: keyName === undefined ? "Change" : "Add",
            keyName,
            typeOptions: schemaTypeOptions(document.types, [...context.assetTypes].sort()),
            initialChoice,
            enumNameSuggestions: this.services.enumNameSuggestions(document.types),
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
