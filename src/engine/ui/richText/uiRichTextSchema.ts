import {ENGINE_COMPONENT_CATEGORIES} from "../../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../../scene/componentSchemaBuilder";
import type {StructFieldType} from "../../scene/fieldSchema";
import type {SchemaEntry} from "../../scene/schemaEntries";
import {UI_TEXT_WRAPS} from "../layout/flexStyle";
import {UiRichText} from "./uiRichText";
import {UiRichTextLink, UiRichTextLinkPiece} from "./uiRichTextLink";
import {UI_RICH_TEXT_FONTS, UI_RICH_TEXT_SPAN_TYPE_NAME, UiRichTextSpanFields} from "./uiRichTextSpan";
import {UiRichTextState} from "./uiRichTextState";
import {UI_RICH_TEXT_THEME_RESOURCE_NAME, UiRichTextTheme} from "./uiRichTextTheme";

function richTextSpanFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: UI_RICH_TEXT_SPAN_TYPE_NAME,
        fields: structFields<UiRichTextSpanFields>().string("text").enum("font", UI_RICH_TEXT_FONTS).textColor("foreground").textColor("background").nullableString("link").build(),
        create: () => new UiRichTextSpanFields(),
    };
}

export const UI_RICH_TEXT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiRichText, "UiRichText").list("spans", richTextSpanFieldType()).enum("wrap", UI_TEXT_WRAPS).category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_RICH_TEXT_STATE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiRichTextState, "UiRichTextState").implied().category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_RICH_TEXT_LINK_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiRichTextLink, "UiRichTextLink").entity("richText").string("link").integer("spanIndex").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_RICH_TEXT_LINK_PIECE_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(UiRichTextLinkPiece, "UiRichTextLinkPiece").entity("richText").entity("link").category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};

export const UI_RICH_TEXT_THEME_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(UiRichTextTheme, UI_RICH_TEXT_THEME_RESOURCE_NAME).textColor("linkForeground").textColor("hoveredLinkForeground").textColor("pressedLinkForeground")
        .textColor("focusedLinkForeground").textColor("hoveredLinkBackground").textColor("pressedLinkBackground").textColor("focusedLinkBackground")
        .category(ENGINE_COMPONENT_CATEGORIES.ui).build(),
};
