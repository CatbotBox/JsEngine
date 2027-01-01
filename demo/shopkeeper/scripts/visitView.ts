import {goodsTally, listPriceOf, missingGoodsOf, stockOf, supplierCostOf, unitsIn} from "./goods";
import {obstacleOf, orderFineOf} from "./dealRules";
import {NO_REGULAR, trustStars} from "./regulars";
import {specialAnswersOf} from "./specialDeals";
import {visitorOf} from "./visitors";
import {awaitsAdvice, canHaggle, canLook, sellsGoods} from "./visitForms";
import {ShopHintKind} from "./components";
import {VisitForm} from "../generated/resources";
import type {ShopConfig, ShopPeople, ShopState, Visit} from "../generated/resources";

const PATIENCE_LEFT = "♥";
const PATIENCE_LOST = "♡";
const LAST_TRY = 1;
const NONE = 0;
const ONE = 1;

export interface VisitNote {
    readonly text: string;
    readonly warns: boolean;
}

export interface VisitAnswers {
    readonly take: string;
    readonly ask: string;
    readonly hint: ShopHintKind;
}

export function speakerOf(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>): string {
    const {name} = visitorOf(config, people, visit), {regular} = visit;
    return regular === NO_REGULAR ? name : `${name} (trust ${trustStars(people, state.regulars[regular].trust)})`;
}

function wordsOf(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>): string {
    if (visit.form === VisitForm.Special) return specialAnswersOf(config, people, state, visit).words;
    return visit.reply === "" ? visit.words : visit.reply;
}

export function requestOf(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>): string {
    return `${speakerOf(config, people, state, visit)}: "${wordsOf(config, people, state, visit)}"`;
}

export function isLastChance({reply, patience, startingPatience}: Readonly<Visit>): boolean {
    return reply !== "" && patience === LAST_TRY && patience < startingPatience;
}

export function patienceOf(visit: Readonly<Visit>): string {
    if (isLastChance(visit)) return `Last chance! ${PATIENCE_LEFT}`;
    return `Patience ${PATIENCE_LEFT.repeat(visit.patience)}${PATIENCE_LOST.repeat(Math.max(NONE, visit.startingPatience - visit.patience))}`;
}

function missingText(config: ShopConfig, state: ShopState, visit: Readonly<Visit>): string {
    const missing = missingGoodsOf(state, visit.goods);
    if (unitsIn(visit.goods) === ONE) return `No ${goodsTally(config, missing)} on the shelf!`;
    return missing.length === ONE ? `Short of ${goodsTally(config, missing)}!` : `Short of ${unitsIn(missing)} goods!`;
}

export function visitNoteOf(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>, pickedItem: number): VisitNote {
    const quiet = (text: string): VisitNote => ({text, warns: false}), warning = (text: string): VisitNote => ({text, warns: true});
    if (visit.form === VisitForm.Special) {
        const {note} = specialAnswersOf(config, people, state, visit);
        return note === "" ? quiet(note) : warning(note);
    }
    if (sellsGoods(visit) && missingGoodsOf(state, visit.goods).length !== NONE) {
        const fine = visit.form === VisitForm.Collect ? ` "No" costs ${orderFineOf(people, state, visit.offer)}g.` : "";
        return warning(`${missingText(config, state, visit)}${fine}`);
    }
    if (visit.form === VisitForm.Seller) {
        const obstacle = obstacleOf(config, state, visit, visit.limit);
        return obstacle === undefined ? quiet(`Usual ${supplierCostOf(config, visit.goods)}g`) : warning(obstacle);
    }
    if (visit.form === VisitForm.Collect) return quiet("All of it is on the shelf.");
    if (canHaggle(visit)) return quiet(`List ${listPriceOf(config, visit.goods)}g`);
    if (stockOf(state, pickedItem) > NONE) return quiet("");
    return visit.reply === "" ? quiet("Pick an item to suggest.") : warning("Pick something you have.");
}

export function canTakeOffer(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>, pickedItem: number): boolean {
    if (visit.form === VisitForm.Special) return specialAnswersOf(config, people, state, visit).canTake;
    return awaitsAdvice(visit) ? stockOf(state, pickedItem) > NONE : obstacleOf(config, state, visit, visit.offer) === undefined;
}

export function canRefuseVisit(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>): boolean {
    return visit.form !== VisitForm.Special || specialAnswersOf(config, people, state, visit).canRefuse;
}

export function answersFor(config: ShopConfig, people: ShopPeople, state: ShopState, visit: Readonly<Visit>, pickedItem: number): VisitAnswers {
    switch (visit.form) {
        case VisitForm.Seller:
            return {take: `Buy ${visit.offer}g`, ask: "Bid", hint: canLook(visit) ? ShopHintKind.SellerAnswers : ShopHintKind.LookedAnswers};
        case VisitForm.Order:
            return {take: `Agree ${visit.offer}g`, ask: "Ask", hint: ShopHintKind.OrderAnswers};
        case VisitForm.Collect:
            return {take: `Hand over ${visit.offer}g`, ask: "", hint: ShopHintKind.CollectAnswers};
        case VisitForm.Special: {
            const {take, canRefuse} = specialAnswersOf(config, people, state, visit);
            return {take, ask: "", hint: canRefuse ? ShopHintKind.CollectAnswers : ShopHintKind.ThankAnswers};
        }
        default:
            if (canHaggle(visit)) return {take: `Sell ${visit.offer}g`, ask: "Ask", hint: ShopHintKind.Answers};
            return {take: stockOf(state, pickedItem) > NONE ? `Suggest ${config.items[pickedItem].name}` : "Suggest", ask: "", hint: ShopHintKind.AdviceAnswers};
    }
}
