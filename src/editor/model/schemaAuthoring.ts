import type {SceneJsonObject} from "../../engine/scene";
import type {EditorAssetTypeDescription} from "../editorProtocol";
import type {EditorNoticeLevel} from "./editorSession";
import type {ProjectFileOperations} from "./fileUndo";
import {RenameResourceFieldCommand} from "./resourceFieldRename";
import type {ResourceFieldReferences} from "./resourceFieldRename";
import {applySchemaEditToFile} from "./schemaDocuments";
import type {SchemaEdit} from "./schemaEdits";
import type {SchemaDocument} from "./schemaStructs";
import type {SchemaBase, SchemaTypeChoice} from "./schemaTypeChoices";
import {namedEnumMembers} from "./schemaTypeOptions";
import type {DescribedFields, SchemaTypeOption} from "./schemaTypeOptions";
import type {SchemaTypeContext} from "./schemaTypeProblems";
import type {UndoCommand} from "./undoStack";

export interface SchemaAuthoringHost {
    readonly files: ProjectFileOperations;

    record(command: UndoCommand): void;

    notice(level: EditorNoticeLevel, text: string): void;

    run<T>(work: () => Promise<T>): Promise<T | undefined>;
}

export interface SchemaTypeForm {
    readonly option: SchemaTypeOption;
    readonly members: string;
    readonly nullable: boolean;
    readonly list: boolean;
}

const FIELD_SEPARATOR = ", ";
const NO_MEMBERS = "";

export function resetNoticeText(fieldPaths: readonly string[]): string {
    return `${fieldPaths.join(FIELD_SEPARATOR)}: the old value could not be converted to the new type, so it was reset to the new type's default`;
}

export function authorSchemaEdit(host: SchemaAuthoringHost, path: string, label: string, edit: SchemaEdit, references: ResourceFieldReferences): Promise<SchemaDocument | undefined> {
    return host.run(async () => {
        const applied = await applySchemaEditToFile(host.files, path, label, edit);
        if (applied.renamedField === undefined) {
            host.record(applied.command);
        } else {
            const rename = {...applied.renamedField, path, type: applied.saved.type};
            host.record(new RenameResourceFieldCommand(applied.command, rename, references));
            await references.renameField(rename);
        }
        if (applied.resetFields.length > 0) host.notice("warn", resetNoticeText(applied.resetFields));
        return applied.saved;
    });
}

export interface DescribedProject {
    readonly schemas: ReadonlyMap<string, DescribedFields>;
    readonly resourceSchemas: ReadonlyMap<string, DescribedFields>;
    readonly assetTypes: ReadonlyMap<string, EditorAssetTypeDescription>;
}

function describedEnums(project: DescribedProject): ReadonlyMap<string, readonly string[]> {
    return namedEnumMembers([...project.schemas.values(), ...project.resourceSchemas.values()]);
}

export function schemaTypeContextOf(project: DescribedProject, types: SceneJsonObject): SchemaTypeContext {
    const enums = describedEnums(project);
    const assetTypes = new Set([...project.assetTypes.values()].filter(type => !type.dataAsset).map(type => type.name));
    return {types, assetTypes, engineEnumMembers: name => types[name] === undefined ? enums.get(name) : undefined};
}

export function engineEnumNamesOf(project: DescribedProject, types: SceneJsonObject): string[] {
    return [...describedEnums(project).keys()].filter(name => types[name] === undefined).sort();
}

export function takesMembers(option: SchemaTypeOption): boolean {
    return option.base.kind === "enum";
}

export function enumMembersOf(base: SchemaBase): string {
    return base.kind === "enum" ? base.members : NO_MEMBERS;
}

export function choiceOfForm(form: SchemaTypeForm): SchemaTypeChoice {
    const base = form.option.base;
    return {base: base.kind === "enum" ? {kind: "enum", members: form.members.trim()} : base, nullable: form.nullable, list: form.list};
}
