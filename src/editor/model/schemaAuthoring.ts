import type {SceneJsonObject} from "../../engine/scene";
import type {EditorAssetTypeDescription} from "../editorProtocol";
import type {EditorNoticeLevel} from "./editorSession";
import type {ProjectFileOperations} from "./fileUndo";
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
    readonly detail: string;
    readonly nullable: boolean;
    readonly list: boolean;
}

const KEY_SEPARATOR = ", ";
const NO_DETAIL = "";

export function resetNoticeText(keyPaths: readonly string[]): string {
    return `${keyPaths.join(KEY_SEPARATOR)}: the old value could not be converted to the new type, so it was reset to the new type's default`;
}

export function authorSchemaEdit(host: SchemaAuthoringHost, path: string, label: string, edit: SchemaEdit): Promise<SchemaDocument | undefined> {
    return host.run(async () => {
        const applied = await applySchemaEditToFile(host.files, path, label, edit);
        host.record(applied.command);
        if (applied.resetKeys.length > 0) host.notice("warn", resetNoticeText(applied.resetKeys));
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

export function enumNameSuggestionsOf(project: DescribedProject, types: SceneJsonObject): string[] {
    return [...describedEnums(project).keys()].filter(name => types[name] === undefined).sort();
}

export function needsDetail(option: SchemaTypeOption): boolean {
    return option.base.kind === "enum" || (option.base.kind === "named" && option.base.name === NO_DETAIL);
}

export function detailOf(base: SchemaBase): string {
    if (base.kind === "enum") return base.members;
    return base.kind === "named" ? base.name : NO_DETAIL;
}

export function choiceOfForm(form: SchemaTypeForm): SchemaTypeChoice {
    const base = form.option.base;
    const detail = form.detail.trim();
    if (base.kind === "enum") return {base: {kind: "enum", members: detail}, nullable: form.nullable, list: form.list};
    if (needsDetail(form.option)) return {base: {kind: "named", name: detail}, nullable: form.nullable, list: form.list};
    return {base, nullable: form.nullable, list: form.list};
}
