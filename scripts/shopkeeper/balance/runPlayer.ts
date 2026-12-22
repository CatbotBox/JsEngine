import type {World} from "../../../src/engine/core";
import {Mulberry32Random, Random} from "../../../src/engine/math";
import {ShopConfig, ShopPhase, ShopState} from "../../../demo/shopkeeper/generated/config";
import {Customer} from "../../../demo/shopkeeper/scripts/components";
import {shopGoalsOf} from "../../../demo/shopkeeper/scripts/shopGoals";
import {askCustomer, AskOutcome, buyStock, buyUpgrade, finishVisit, openNextDay, refuseCustomer, rollCustomer, sellItem, UpgradeOutcome, welcomeCustomer} from "../../../demo/shopkeeper/scripts/shopRules";
import {minutesPlayed} from "./playTime";
import {NoviceHaggle, NovicePolicy} from "./policies/novicePolicy";
import {AnswerKind} from "./policies/shopPolicy";
import type {ShopPolicy} from "./policies/shopPolicy";
import {Investing, SkilledPolicy} from "./policies/skilledPolicy";
import {PolicyKind, RunOutcome} from "./runTypes";
import type {RunJob, RunResult, UpgradePurchase} from "./runTypes";
import {ShopView} from "./shopView";

const POLICY_SEED_SALT = 0x5a17;
const EMPTY_SHELF = 0;
const NO_RUSH = 0;

function policyFor(kind: PolicyKind, seed: number): ShopPolicy {
    switch (kind) {
        case PolicyKind.Accepter:
            return new NovicePolicy(new Mulberry32Random(seed ^ POLICY_SEED_SALT), NoviceHaggle.TakesFirstOffer);
        case PolicyKind.Novice:
            return new NovicePolicy(new Mulberry32Random(seed ^ POLICY_SEED_SALT), NoviceHaggle.AsksOnce);
        case PolicyKind.Skilled:
            return new SkilledPolicy(Investing.BuysUpgrades);
        case PolicyKind.Saver:
            return new SkilledPolicy(Investing.OnlySaves);
        case PolicyKind.Collector:
            return new SkilledPolicy(Investing.BuysEverything);
    }
}

export class RunPlayer {
    private readonly state: ShopState;
    private readonly config: ShopConfig;
    private readonly random: Random;
    private readonly view: ShopView;
    private readonly policy: ShopPolicy;
    private readonly upgrades: UpgradePurchase[] = [];
    private readonly counts = {customers: 0, sales: 0, asks: 0, walkOuts: 0, missed: 0, restocks: 0, rushes: 0, rushGold: 0};
    private evenings = 0;

    public constructor(private readonly world: World, private readonly job: RunJob) {
        this.state = world.resources.get(ShopState);
        this.config = world.resources.get(ShopConfig);
        this.random = world.resources.get(Random);
        this.view = new ShopView(world);
        this.policy = policyFor(job.settings.policy, job.settings.seed);
    }

    public play(): RunResult {
        const {state, job} = this;
        while (state.phase === ShopPhase.Waiting || state.phase === ShopPhase.DayOver) {
            if (state.day > job.settings.maxDays) break;
            if (state.phase === ShopPhase.DayOver) this.spendEvening();
            else this.serveCustomer();
        }
        const outcome = state.phase === ShopPhase.Won ? RunOutcome.Won : state.phase === ShopPhase.Bankrupt ? RunOutcome.Bankrupt : RunOutcome.TimedOut;
        return {
            label: job.label, seed: job.settings.seed, outcome, days: state.day, minutes: minutesPlayed(this.config, this.counts, this.evenings, this.upgrades.length),
            upgrades: this.upgrades, counts: this.counts, goals: [...shopGoalsOf(this.world).earned], error: null,
        };
    }

    private serveCustomer(): void {
        const {world, policy, view, counts} = this;
        this.restock();
        const customer = new Customer();
        rollCustomer(this.config, this.state, this.random, customer);
        welcomeCustomer(world, customer);
        counts.customers++;
        const shown = view.customer(customer);
        policy.meetCustomer(view, shown);
        if (view.item(customer.item).stock === EMPTY_SHELF && policy.restocksForCustomer(view, shown)) this.buy(customer.item);
        if (view.item(customer.item).stock === EMPTY_SHELF) {
            counts.missed++;
            refuseCustomer(world, customer);
        } else this.haggle(customer);
        finishVisit(world);
    }

    private haggle(customer: Customer): void {
        let stays = true;
        while (stays) stays = this.staysAfterAnswer(customer);
    }

    private staysAfterAnswer(customer: Customer): boolean {
        const {world, state, counts} = this, answer = this.policy.answer(this.view, this.view.customer(customer)), goldBefore = state.gold;
        if (answer.kind === AnswerKind.Refuse) {
            refuseCustomer(world, customer);
            return false;
        }
        if (answer.kind === AnswerKind.Accept) sellItem(world, customer, customer.offer);
        else {
            counts.asks++;
            const outcome = askCustomer(world, customer, answer.gold);
            if (outcome === AskOutcome.Raised) return true;
            if (outcome === AskOutcome.WalkedOut) {
                counts.walkOuts++;
                return false;
            }
        }
        counts.sales++;
        this.policy.seeSale(this.view, customer.item, state.gold - goldBefore);
        return false;
    }

    private restock(): void {
        let item = this.policy.itemToRestock(this.view);
        while (item !== undefined) {
            this.buy(item);
            item = this.policy.itemToRestock(this.view);
        }
    }

    private buy(item: number): void {
        const {stock: stockBefore, restockCost, usualRestockCost} = this.view.item(item), rushGold = restockCost - usualRestockCost;
        buyStock(this.world, item);
        if (this.view.item(item).stock === stockBefore) throw new Error(`the ${this.job.settings.policy} policy could not restock ${this.view.item(item).name}: ${this.state.message}`);
        this.counts.restocks++;
        this.counts.rushGold += rushGold;
        if (rushGold > NO_RUSH) this.counts.rushes++;
    }

    private spendEvening(): void {
        this.evenings++;
        for (let upgrade = this.wantedUpgrade(); upgrade !== undefined; upgrade = this.wantedUpgrade()) {
            const {name} = this.config.upgrades[upgrade];
            if (buyUpgrade(this.world, upgrade) !== UpgradeOutcome.Bought) throw new Error(`the ${this.job.settings.policy} policy could not buy ${name}: ${this.state.upgradeNotice}`);
            this.upgrades.push({name, day: this.state.day});
        }
        openNextDay(this.world);
    }

    private wantedUpgrade(): number | undefined {
        const offered = this.view.offeredUpgrades(), allowed = this.job.settings.allowedUpgradesOrNullForAll;
        return this.policy.upgradeToBuy(this.view, allowed === null ? offered : offered.filter(({upgrade}) => allowed.includes(upgrade.name)));
    }
}
