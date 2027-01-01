import type {World} from "../../../src/engine/core";
import {Mulberry32Random} from "../../../src/engine/math";
import {ShopConfig, ShopPeople, ShopPhase, ShopState} from "../../../demo/shopkeeper/generated/resources";
import {Customer} from "../../../demo/shopkeeper/scripts/components";
import {DealOutcome} from "../../../demo/shopkeeper/scripts/dealEnds";
import {LotOutcome, setFairLot, settleAuction} from "../../../demo/shopkeeper/scripts/fairAuction";
import {askCustomer, lookAtGoods, refuseCustomer, suggestItem, takeOffer} from "../../../demo/shopkeeper/scripts/dealRules";
import {shopGoalsOf} from "../../../demo/shopkeeper/scripts/shopGoals";
import {buyStock, buyUpgrade, finishVisit, openNextDay, openShop, receiveCustomer, UpgradeOutcome, welcomeCustomer} from "../../../demo/shopkeeper/scripts/shopRules";
import {auctionResultOf, fairCrowdOn} from "../../../demo/shopkeeper/scripts/townFair";
import {minutesPlayed} from "./playTime";
import {NoviceHaggle, NovicePolicy} from "./policies/novicePolicy";
import {BookPolicy} from "./policies/bookPolicy";
import {ReaderPolicy} from "./policies/readerPolicy";
import {AnswerKind} from "./policies/shopPolicy";
import type {Answer, ShopPolicy} from "./policies/shopPolicy";
import {Investing, SkilledPolicy} from "./policies/skilledPolicy";
import {FairHabit, PolicyKind, RunOutcome} from "./runTypes";
import type {AuctionedLot, FormCounts, RunJob, RunResult, UpgradePurchase} from "./runTypes";
import {ShopView} from "./shopView";

const POLICY_SEED_SALT = 0x5a17;
const PLAYED_PHASES: readonly ShopPhase[] = [ShopPhase.Morning, ShopPhase.Waiting, ShopPhase.Auction, ShopPhase.DayOver];
const HABITS_FOR_EACH_CROWD: readonly FairHabit[] = [FairHabit.Own, FairHabit.LowestPrice];
const LEAST_GOLD = 1;
const NONE = 0;
const ASKED_ONCE = 1;
const MOST_ANSWERS = 40;

function policyFor(world: World, kind: PolicyKind, seed: number): ShopPolicy {
    switch (kind) {
        case PolicyKind.Accepter:
            return new NovicePolicy(new Mulberry32Random(seed ^ POLICY_SEED_SALT), NoviceHaggle.TakesFirstOffer);
        case PolicyKind.Novice:
            return new NovicePolicy(new Mulberry32Random(seed ^ POLICY_SEED_SALT), NoviceHaggle.AsksOnce);
        case PolicyKind.Skilled:
            return new SkilledPolicy(Investing.BuysUpgrades);
        case PolicyKind.Reader:
            return new ReaderPolicy(world.resources.get(ShopPeople), world.resources.get(ShopConfig), new Mulberry32Random(seed ^ POLICY_SEED_SALT));
        case PolicyKind.Book:
            return new BookPolicy(world.resources.get(ShopPeople));
        case PolicyKind.Saver:
            return new SkilledPolicy(Investing.OnlySaves);
        case PolicyKind.Collector:
            return new SkilledPolicy(Investing.BuysEverything);
    }
}

export class RunPlayer {
    private readonly state: ShopState;
    private readonly config: ShopConfig;
    private readonly view: ShopView;
    private readonly policy: ShopPolicy;
    private readonly upgrades: UpgradePurchase[] = [];
    private readonly counts = {customers: 0, sales: 0, asks: 0, walkOuts: 0, missed: 0, restocks: 0, deliveries: 0, deliveryGold: 0, askedOnce: 0};
    private readonly forms: Record<string, FormCounts> = {};
    private readonly lots: AuctionedLot[] = [];
    private firstFairItemOrNull: number | null = null;
    private evenings = 0;

    public constructor(private readonly world: World, private readonly job: RunJob) {
        this.state = world.resources.get(ShopState);
        this.config = world.resources.get(ShopConfig);
        this.view = new ShopView(world);
        this.policy = policyFor(world, job.settings.policy, job.settings.seed);
    }

    public play(): RunResult {
        const {state, job} = this;
        while (PLAYED_PHASES.includes(state.phase)) {
            if (state.day > job.settings.maxDays) break;
            if (state.phase === ShopPhase.DayOver) this.spendEvening();
            else if (state.phase === ShopPhase.Morning) this.visitMarket();
            else if (state.phase === ShopPhase.Auction) this.watchAuction();
            else this.serveCustomer();
        }
        const outcome = state.phase === ShopPhase.Won ? RunOutcome.Won : state.phase === ShopPhase.Bankrupt ? RunOutcome.Bankrupt : RunOutcome.TimedOut;
        return {
            label: job.label, seed: job.settings.seed, outcome, days: state.day, minutes: minutesPlayed(this.config, this.counts, this.evenings, this.upgrades.length),
            upgrades: this.upgrades, counts: this.counts, forms: this.forms, goals: [...shopGoalsOf(this.world).earned], lots: this.lots, error: null,
        };
    }

    private visitMarket(): void {
        this.sendLot();
        this.restock();
        openShop(this.world);
    }

    private sendLot(): void {
        const {view, job: {settings: {fairHabit, policy}}} = this;
        if (!view.sendsToFair || fairHabit === FairHabit.Nothing) return;
        const plan = this.policy.lotToSend(view, fairHabit === FairHabit.SameGoods ? this.firstFairItemOrNull : null);
        if (plan === undefined) return;
        const {item, count} = plan, lowestGold = fairHabit === FairHabit.LowestPrice ? LEAST_GOLD : plan.lowestGold;
        this.firstFairItemOrNull ??= item;
        while (view.item(item).stock < count) this.buy(item);
        if (setFairLot(this.world, item, count, lowestGold) !== LotOutcome.Set) throw new Error(`the ${policy} policy could not send ${count} ${view.item(item).name} to the fair`);
    }

    private watchAuction(): void {
        const {state} = this, {lot} = state.fair, crowd = fairCrowdOn(this.world.resources.get(ShopPeople), state, state.day);
        if (lot === undefined || crowd === undefined) throw new Error("an auction without a lot or a crowd");
        this.lots.push({crowd: crowd.name, item: this.config.items[lot.item].name, count: lot.count, ...auctionResultOf(lot)});
        settleAuction(this.world);
    }

    private serveCustomer(): void {
        const {world, state, policy, view, counts} = this;
        this.restock();
        const customer = new Customer();
        receiveCustomer(world, customer);
        welcomeCustomer(world);
        counts.customers++;
        const shown = view.customer(), goldBefore = state.gold;
        policy.meetCustomer(view, shown);
        if (shown.missing.length !== NONE && policy.restocksForCustomer(view, shown)) {
            for (const {item, count} of shown.missing) for (let unit = 0; unit < count; unit++) this.buy(item);
        }
        if (view.customer().missing.length !== NONE) {
            counts.missed++;
            refuseCustomer(world, customer);
        } else this.deal(customer);
        this.countForm(shown.form, state.gold - goldBefore);
        finishVisit(world);
    }

    private countForm(form: string, gold: number): void {
        const {visits, gold: goldSoFar} = this.forms[form] ?? {visits: NONE, gold: NONE};
        this.forms[form] = {visits: visits + 1, gold: goldSoFar + gold};
    }

    private deal(customer: Customer): void {
        const asksBefore = this.counts.asks;
        let outcome: DealOutcome = DealOutcome.Continued;
        for (let answers = 0; outcome === DealOutcome.Continued; answers++) {
            if (answers > MOST_ANSWERS) throw new Error(`the ${this.job.settings.policy} policy never finished with a customer`);
            outcome = this.answer(customer);
        }
        if (outcome === DealOutcome.WalkedOut) this.counts.walkOuts++;
        if (outcome === DealOutcome.Agreed && this.counts.asks - asksBefore === ASKED_ONCE) this.counts.askedOnce++;
    }

    private answer(customer: Customer): DealOutcome {
        const {world, state, view, counts} = this, shown = view.customer(customer.mood), answer = this.policy.answer(view, shown), goldBefore = state.gold;
        if (answer.kind === AnswerKind.Refuse) {
            if (refuseCustomer(world, customer) === DealOutcome.Impossible) throw new Error(`the ${this.job.settings.policy} policy refused someone who stays: ${JSON.stringify(shown)}`);
            return DealOutcome.Impossible;
        }
        if (answer.kind === AnswerKind.Ask) counts.asks++;
        const outcome = this.outcomeOf(answer, customer);
        if (outcome === DealOutcome.Impossible) throw new Error(`the ${this.job.settings.policy} policy gave an impossible answer: ${JSON.stringify(answer)} to ${JSON.stringify(shown)}`);
        if (outcome !== DealOutcome.Agreed) return outcome;
        counts.sales++;
        if (state.gold > goldBefore) this.policy.seeSale(view, shown, state.gold - goldBefore);
        return outcome;
    }

    private outcomeOf({kind, gold, item}: Answer, customer: Customer): DealOutcome {
        switch (kind) {
            case AnswerKind.Ask:
                return askCustomer(this.world, customer, gold);
            case AnswerKind.Look:
                return lookAtGoods(this.world, customer);
            case AnswerKind.Suggest:
                return suggestItem(this.world, customer, item);
            default:
                return takeOffer(this.world, customer);
        }
    }

    private restock(): void {
        let item = this.policy.itemToRestock(this.view);
        while (item !== undefined) {
            this.buy(item);
            item = this.policy.itemToRestock(this.view);
        }
    }

    private buy(item: number): void {
        const {stock: stockBefore, restockCost, marketCost} = this.view.item(item), delivered = !this.view.isMorning;
        buyStock(this.world, item);
        if (this.view.item(item).stock === stockBefore) throw new Error(`the ${this.job.settings.policy} policy could not restock ${this.view.item(item).name}: ${this.state.message}`);
        this.counts.restocks++;
        if (!delivered) return;
        this.counts.deliveryGold += restockCost - marketCost;
        this.counts.deliveries++;
    }

    private spendEvening(): void {
        this.evenings++;
        for (let upgrade = this.wantedUpgrade(); upgrade !== undefined; upgrade = this.wantedUpgrade()) {
            const {name} = this.config.upgrades[upgrade];
            if (buyUpgrade(this.world, upgrade) !== UpgradeOutcome.Bought) throw new Error(`the ${this.job.settings.policy} policy could not buy ${name}: ${this.state.notice}`);
            this.upgrades.push({name, day: this.state.day});
        }
        openNextDay(this.world);
    }

    private wantedUpgrade(): number | undefined {
        const offered = this.view.offeredUpgrades(), {allowedUpgradesOrNullForAll: allowed, fairHabit} = this.job.settings;
        const choice = allowed === null ? offered : offered.filter(({upgrade}) => allowed.includes(upgrade.name));
        return (HABITS_FOR_EACH_CROWD.includes(fairHabit) ? this.policy.upgradeForFair(this.view, choice) : undefined) ?? this.policy.upgradeToBuy(this.view, choice);
    }
}
