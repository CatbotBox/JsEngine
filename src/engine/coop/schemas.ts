import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {resourceSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {CoopSettings} from "./coopSettings";

const PORT_RANGE: IntegerFieldBuildOptions = {min: 1, max: 65535};
const NON_NEGATIVE: IntegerFieldBuildOptions = {min: 0};

export const COOP_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(CoopSettings, "CoopSettings").integer("defaultPort", PORT_RANGE).integer("keptRecentAddresses", NON_NEGATIVE)
        .string("ownServerAddress").string("unknownAddress").string("noLanAddress")
        .string("joinFailedHeading").string("hostFailedHeading").string("disconnectedHeading")
        .string("refused").string("timedOut").string("closedByHost").string("versionMismatch").string("failed").string("hostEnded").string("connectionLost")
        .category(ENGINE_COMPONENT_CATEGORIES.network).build(),
};
