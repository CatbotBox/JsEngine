import type {EnumFieldType, FieldType, NumberFieldOptions} from "../../engine/scene";

const NULLABLE_MARK = "?";
const OPTION_SEPARATOR = ", ";
const MEMBER_SEPARATOR = "|";
const MAX_MEMBERS_LISTED = 12;

function nullableMark(nullable: boolean | undefined): string {
    return nullable === true ? NULLABLE_MARK : "";
}

function optionsText(options: NumberFieldOptions | undefined): string {
    if (options === undefined) return "";
    const entries = Object.entries(options).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}=${String(value)}`);
    return entries.length === 0 ? "" : `(${entries.join(OPTION_SEPARATOR)})`;
}

function aliasPrefix(typeName: string | undefined): string {
    return typeName === undefined ? "" : `${typeName} `;
}

function enumText({typeName, members}: EnumFieldType): string {
    if (typeName !== undefined && members.length > MAX_MEMBERS_LISTED) return typeName;
    return `${typeName ?? "enum"}<${members.map(member => member.name).join(MEMBER_SEPARATOR)}>`;
}

export function fieldTypeText(type: FieldType): string {
    switch (type.kind) {
        case "number":
        case "integer":
            return `${aliasPrefix(type.typeName)}${type.kind}${nullableMark(type.nullable)}${optionsText(type.options)}`;
        case "string":
            return `${aliasPrefix(type.typeName)}string${nullableMark(type.nullable)}`;
        case "entity":
            return `entity${nullableMark(type.nullable)}`;
        case "enum":
            return enumText(type);
        case "asset":
            return `asset<${type.assetType}>`;
        case "list":
            return `list<${fieldTypeText(type.element)}>`;
        case "struct":
            return `${type.typeName ?? "struct"}${nullableMark(type.nullable)}`;
        case "custom":
            return type.typeName;
        default:
            return type.kind;
    }
}
