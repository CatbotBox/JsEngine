import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {CoopHostNote, CoopSettings} from "./coopSettings";

const PORT_RANGE: IntegerFieldBuildOptions = {min: 1, max: 65535};
const NON_NEGATIVE: IntegerFieldBuildOptions = {min: 0};
const AT_LEAST_ONE: IntegerFieldBuildOptions = {min: 1};
const HOST_NOTE_TYPE_NAME = "CoopHostNote";

export const COOP_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(CoopSettings, "CoopSettings").integer("defaultPort", PORT_RANGE).integer("keptRecentAddresses", NON_NEGATIVE)
        .string("ownServerAddress").string("unknownAddress").string("noLanAddress")
        .string("joinFailedHeading").string("hostFailedHeading").string("disconnectedHeading")
        .string("refused").string("timedOut").string("closedByHost").string("versionMismatch").string("failed").string("hostEnded").string("connectionLost")
        .integer("textColumns", AT_LEAST_ONE).string("padCharacters").string("addressSeparator").string("recent")
        .struct("hostNote", structFields<CoopHostNote>().string("keys").string("pad").string("touch").build(), {typeName: HOST_NOTE_TYPE_NAME, create: () => new CoopHostNote()})
        .string("hostUnavailable").string("noLocalServer").string("startingServer").string("connecting")
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
