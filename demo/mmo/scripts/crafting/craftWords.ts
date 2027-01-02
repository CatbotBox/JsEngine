import type {Entity, World} from "@jsengine/engine/core";
import {Interactor} from "@jsengine/engine/interaction";
import {itemKindsOf} from "@jsengine/engine/items";
import {CraftingConfig, JobsConfig} from "../../generated/resources";
import {belongingsOf} from "../belongings/ownBelongings";
import {CRAFTS} from "../jobs/gatherSystem";
import {Worker} from "../jobs/jobComponents";
import {jobOf} from "../jobs/jobList";
import {CraftWork, Station} from "./craftComponents";
import {chosenOf, missingAt, workAt} from "./stationWork";

const ITEM_PLACE = "{item}";
const NEEDS_GAP = ", ";
const ONE = 1;
const WHOLE = 100;

export interface CraftWords {
    readonly action: string;
    readonly about: string;
    readonly next: string;
    readonly isMissing: boolean;
    readonly donePercent: number;
}

export function craftWordsOf(world: World, own: Entity): CraftWords | undefined {
    const entities = world.entityManager, config = world.resources.get(CraftingConfig), kinds = itemKindsOf(world), belongings = belongingsOf(world, own), craft = entities.getComponent<CraftWork>(own, CraftWork), worker = entities.getComponent<Worker>(own, Worker);
    const spot = entities.getComponent<Interactor>(own, Interactor)?.spot, station = spot === undefined ? undefined : entities.getComponent<Station>(spot, Station);
    if (belongings === undefined || craft === undefined || worker === undefined || station === undefined || jobOf(world.resources.get(JobsConfig), worker.job)?.activity !== CRAFTS) return undefined;
    const works = workAt(station.kind, config, belongings, kinds);
    const work = chosenOf(works, craft.recipe);
    if (work === undefined) return undefined;
    const {recipe, repairs} = work, {words} = config, isMissing = missingAt(work, belongings) !== undefined, counted = (kind: string, count: number): string => `${count} ${(count === ONE ? kinds.kindOf(kind)?.name : kinds.kindOf(kind)?.plural) ?? kind}`;
    const name = repairs === undefined && recipe.count > ONE ? counted(recipe.makes, recipe.count) : kinds.kindOf(repairs?.kind ?? recipe.makes)?.name ?? "";
    return {
        action: repairs === undefined ? words.make : words.repair, next: works.length === ONE ? "" : words.next, isMissing, donePercent: Math.round(craft.done / recipe.work * WHOLE),
        about: (isMissing ? words.needs : words.makes).replace(ITEM_PLACE, name) + recipe.needs.map(({kind, count}) => counted(kind, count)).join(NEEDS_GAP),
    };
}
