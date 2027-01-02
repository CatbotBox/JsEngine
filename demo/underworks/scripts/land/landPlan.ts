import type {TileMap} from "@jsengine/engine/tileMaps";
import type {GroundLook, LandLook, ThingLook} from "../../generated/resources";
import {chanceAt} from "./landNoise";
import {PixelPicture} from "./landPixels";

const NO_GROUND = -1;
const THING_SEED = 101;
const PICK_SEED = 102;
const RIGHT_SEED = 103;
const DOWN_SEED = 104;
const MIDDLE = 0.5;

export interface Ground {
    readonly look: GroundLook;
    readonly picture: PixelPicture;
    readonly patch: PixelPicture | undefined;
    readonly face: PixelPicture | undefined;
    readonly scatter: readonly Scatter[];
}

export interface Thing {
    readonly look: ThingLook;
    readonly low: PixelPicture | undefined;
}

export interface PlacedThing {
    readonly thing: Thing;
    readonly xPx: number;
    readonly yPx: number;
    readonly chance: number;
    readonly stands: boolean;
}

interface Scatter {
    readonly things: readonly Thing[];
    readonly share: number;
}

interface TilePlan {
    readonly ground: number;
    readonly things: readonly Thing[];
}

export class LandPlan {
    public readonly grounds: readonly Ground[];
    private readonly _byTile: ReadonlyMap<string, TilePlan>;
    private readonly _beyond: number;

    public constructor(private readonly _look: LandLook, private readonly _map: TileMap, private readonly _tilePx: number) {
        const thingNamed = new Map(_look.things.map(look => [look.name, {look, low: look.low === undefined ? undefined : PixelPicture.of(look.low)} satisfies Thing]));
        const thingsOf = (names: readonly string[], user: string): Thing[] => names.map(name => {
            const thing = thingNamed.get(name);
            if (thing === undefined) throw new Error(`LandLook: "${user}" shows the thing "${name}", which isn't in its things`);
            return thing;
        });
        this.grounds = _look.grounds.map(look => {
            if (look.picture === undefined) throw new Error(`LandLook: the ground "${look.name}" has no picture`);
            return {
                look,
                picture: PixelPicture.of(look.picture),
                patch: look.patch === undefined ? undefined : PixelPicture.of(look.patch),
                face: look.face === undefined ? undefined : PixelPicture.of(look.face),
                scatter: _look.scatter.filter(({ground}) => ground === look.name).map(({things, share}) => ({things: thingsOf(things, look.name), share})),
            };
        });
        this._byTile = new Map(_look.tiles.map(({tile, ground, things}) => [tile, {ground: this.indexOf(ground), things: thingsOf(things, tile)}]));
        this._beyond = this.indexOf(_look.beyond);
    }

    public groundAt(column: number, row: number): number {
        return this.planAt(column, row)?.ground ?? this._beyond;
    }

    public thingAt(column: number, row: number): PlacedThing | undefined {
        const plan = this.planAt(column, row);
        if (plan === undefined) return undefined;
        const isFixed = plan.things.length > 0, things = isFixed ? plan.things : this.scatteredAt(plan.ground, column, row);
        if (things === undefined) return undefined;
        const thing = things[Math.floor(chanceAt(column, row, PICK_SEED) * things.length)], spread = thing.look.spreadPx;
        return {
            thing,
            stands: isFixed && thing.look.stands,
            xPx: Math.round((column + MIDDLE) * this._tilePx + (chanceAt(column, row, RIGHT_SEED) - MIDDLE) * spread),
            yPx: Math.round((row + MIDDLE) * this._tilePx + (chanceAt(column, row, DOWN_SEED) - MIDDLE) * spread),
            chance: chanceAt(column, row, THING_SEED),
        };
    }

    private indexOf(ground: string): number {
        const index = this.grounds.findIndex(({look}) => look.name === ground);
        if (index === NO_GROUND) throw new Error(`LandLook: no ground has the name "${ground}"`);
        return index;
    }

    private scatteredAt(ground: number, column: number, row: number): readonly Thing[] | undefined {
        let chance = chanceAt(column, row, THING_SEED + this._look.seed);
        for (const {things, share} of this.grounds[ground].scatter) {
            if (chance < share) return things;
            chance -= share;
        }
        return undefined;
    }

    private planAt(column: number, row: number): TilePlan | undefined {
        const name = this._map.tileIn(column, row)?.name;
        return name === undefined ? undefined : this._byTile.get(name);
    }
}
