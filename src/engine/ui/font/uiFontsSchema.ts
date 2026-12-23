import {FONT_FILE_ASSET_TYPE_NAME} from "../../assets/fontFile";
import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {resourceSchema, structFields} from "../../scene/componentSchemaBuilder";
import type {NumberFieldBuildOptions} from "../../scene/componentSchemaBuilder";
import type {FieldType, ResourceSchema, StructFieldType} from "../../scene/fieldSchema";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UiFontFace, UiFontFaceFile, UiFonts} from "./uiFonts";

const FAMILY_NAME: FieldType = {kind: "string", nullable: false};
const SIZE_ROWS: NumberFieldBuildOptions = {min: 0};

function uiFontsSchema(): ResourceSchema<UiFonts> {
    const file: StructFieldType = {
        kind: "struct",
        typeName: "UiFontFaceFile",
        fields: structFields<UiFontFaceFile>().asset("file", FONT_FILE_ASSET_TYPE_NAME).string("weight").string("style").build(),
        create: () => new UiFontFaceFile(),
    };
    const face = structFields<UiFontFace>().string("family").list("files", file).list("fallbackFamilies", FAMILY_NAME).build();
    const options = {typeName: "UiFontFace", create: () => new UiFontFace()};
    return resourceSchema(UiFonts, "UiFonts").nullableStruct("text", face, options).nullableStruct("heading", face, options).nullableStruct("code", face, options)
        .number("sizeRows", SIZE_ROWS).category(ENGINE_COMPONENT_CATEGORIES.ui).build();
}

export const UI_FONTS_SCHEMA_ENTRY: SchemaEntry = {kind: "resourceSchema", build: uiFontsSchema};
