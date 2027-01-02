import {Component} from "@jsengine/engine/core";
import {componentSchema, structFields} from "@jsengine/engine/scene";
import type {Int} from "@jsengine/engine/scene";
import {UNDERWORKS_CATEGORY} from "./groundComponents";

const SHOWN = 1;
const NONE = 0;

export const LandAreaKind = {
    Trade: "Trade",
    Resource: "Resource",
    Danger: "Danger",
    Quiet: "Quiet",
    Free: "Free",
    Camp: "Camp",
} as const;

export type LandAreaKind = typeof LandAreaKind[keyof typeof LandAreaKind];

export const LandBiome = {
    Meadow: "Meadow",
    Forest: "Forest",
    Halls: "Halls",
    Heights: "Heights",
    Underground: "Underground",
} as const;

export type LandBiome = typeof LandBiome[keyof typeof LandBiome];

export class ResourcePlace {
    public kind = "";
    public tier: Int = NONE;
    public x = 0;
    public y = 0;
    public radiusUnits = 0;
}

export class LandArea extends Component {
    public static readonly schema = componentSchema(LandArea, "LandArea")
        .string("title")
        .enum("kind", LandAreaKind)
        .enum("biome", LandBiome)
        .integer("danger")
        .list("work", {kind: "string", nullable: false})
        .number("halfWidthUnits")
        .number("halfHeightUnits")
        .list("resources", {kind: "struct", typeName: "ResourcePlace", fields: structFields<ResourcePlace>().string("kind").integer("tier").number("x").number("y").number("radiusUnits").build(), create: () => new ResourcePlace()})
        .category(UNDERWORKS_CATEGORY)
        .build();

    public title = "";
    public kind: LandAreaKind = LandAreaKind.Trade;
    public biome: LandBiome = LandBiome.Meadow;
    public danger: Int = NONE;
    public work: string[] = [];
    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
    public resources: ResourcePlace[] = [];
}

export class Overhead extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;

    public centreX = 0;
    public centreY = 0;
    public footY = 0;
    public halfWidthUnits = 0;
    public halfHeightUnits = 0;
    public fadedOpacity = SHOWN;
    public forAnyone = true;
}

export class DriftingAir extends Component {
    public static readonly category = UNDERWORKS_CATEGORY;
}

export class LandPiece extends Component {
}

export class LandCrown extends Component {
    public restingX = 0;
    public wave = 0;
    public sways = false;
}
