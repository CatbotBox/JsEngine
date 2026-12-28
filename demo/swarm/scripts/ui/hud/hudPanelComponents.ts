import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

export class SwarmAugmentChoice extends Component {
    public static readonly category = SWARM_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public note: Entity = NULL_ENTITY;
    public cards: Entity = NULL_ENTITY;
    public reroll: Entity = NULL_ENTITY;
    public prompt: Entity = NULL_ENTITY;
    public first: Entity = NULL_ENTITY;
    public second: Entity = NULL_ENTITY;
    public third: Entity = NULL_ENTITY;
}

export function augmentCardsIn({first, second, third}: Readonly<SwarmAugmentChoice>): readonly Entity[] {
    return [first, second, third];
}

export class SwarmAugmentCard extends Component {
    public static readonly category = SWARM_CATEGORY;

    public head: Entity = NULL_ENTITY;
    public key: Entity = NULL_ENTITY;
    public name: Entity = NULL_ENTITY;
    public owned: Entity = NULL_ENTITY;
    public upside: Entity = NULL_ENTITY;
    public downside: Entity = NULL_ENTITY;
}

export class SwarmGameOverTexts extends Component {
    public static readonly category = SWARM_CATEGORY;

    public title: Entity = NULL_ENTITY;
    public score: Entity = NULL_ENTITY;
    public facts: Entity = NULL_ENTITY;
    public augments: Entity = NULL_ENTITY;
    public scoresHeading: Entity = NULL_ENTITY;
    public scores: Entity = NULL_ENTITY;
    public online: Entity = NULL_ENTITY;
    public nameButton: Entity = NULL_ENTITY;
    public nextUnlock: Entity = NULL_ENTITY;
}

export class SwarmShipSelection extends Component {
    public static readonly category = SWARM_CATEGORY;

    public body: Entity = NULL_ENTITY;
    public menu: Entity = NULL_ENTITY;
    public shipPreviewFrame: Entity = NULL_ENTITY;
    public shipPreview: Entity = NULL_ENTITY;
    public shipPicker: Entity = NULL_ENTITY;
    public shipLock: Entity = NULL_ENTITY;
    public shipText: Entity = NULL_ENTITY;
    public statTrack: Entity = NULL_ENTITY;
    public livesFill: Entity = NULL_ENTITY;
    public speedFill: Entity = NULL_ENTITY;
    public fireRateFill: Entity = NULL_ENTITY;
    public bombFill: Entity = NULL_ENTITY;
    public difficultyPicker: Entity = NULL_ENTITY;
    public difficultyLock: Entity = NULL_ENTITY;
    public difficultyText: Entity = NULL_ENTITY;
}
