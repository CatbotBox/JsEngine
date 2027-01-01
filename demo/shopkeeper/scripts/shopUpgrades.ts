import {CONFIG_FILE} from "./configFile";
import {NOT_LISTED} from "./runOptions";
import type {ShopConfig, ShopState, Upgrade} from "../generated/resources";

const NONE = 0;

export interface UpgradeTotals {
    readonly shelfSpace: number;
    readonly customersPerDay: number;
    readonly highestPriceFraction: number;
    readonly patience: number;
}

export function upgradeNamed(config: ShopConfig, name: string): number {
    return config.upgrades.findIndex(upgrade => upgrade.name === name);
}

export function ownsUpgrade(state: ShopState, name: string): boolean {
    return state.upgrades.includes(name);
}

export function isUpgradeInUse(config: ShopConfig, state: ShopState, name: string): boolean {
    return ownsUpgrade(state, name) || config.items.some(({requires}, item) => requires === name && (state.stock[item] ?? NONE) > NONE);
}

export function meetsRequirement(state: ShopState, upgradeOrUndefined: string | undefined): boolean {
    return upgradeOrUndefined === undefined || ownsUpgrade(state, upgradeOrUndefined);
}

export function isItemUnlocked(config: ShopConfig, state: ShopState, item: number): boolean {
    const shopItem = config.items[item];
    return shopItem !== undefined && meetsRequirement(state, shopItem.requires);
}

export function isItemSold(config: ShopConfig, state: ShopState, item: number): boolean {
    return isItemUnlocked(config, state, item) || (state.stock[item] ?? NONE) > NONE;
}

export function unlockedItemsOf(config: ShopConfig, state: ShopState): number[] {
    return config.items.flatMap((_, item) => isItemUnlocked(config, state, item) ? [item] : []);
}

export function soldItemsOf(config: ShopConfig, state: ShopState): number[] {
    return config.items.flatMap((_, item) => isItemSold(config, state, item) ? [item] : []);
}

export function availableUpgradesOf(config: ShopConfig, state: ShopState): number[] {
    const available: number[] = [];
    config.upgrades.forEach((upgrade, index) => {
        if (!ownsUpgrade(state, upgrade.name) && meetsRequirement(state, upgrade.requires)) available.push(index);
    });
    return available;
}

export function ownedUpgradesOf(config: ShopConfig, state: ShopState): Upgrade[] {
    return config.upgrades.filter(upgrade => ownsUpgrade(state, upgrade.name));
}

export function upgradeTotalsOf(config: ShopConfig, state: ShopState): UpgradeTotals {
    let shelfSpace = NONE, customersPerDay = NONE, highestPriceFraction = NONE, patience = NONE;
    for (const upgrade of ownedUpgradesOf(config, state)) {
        shelfSpace += upgrade.effect.shelfSpace;
        customersPerDay += upgrade.effect.customersPerDay;
        highestPriceFraction += upgrade.effect.highestPriceFraction;
        patience += upgrade.effect.patience;
    }
    return {shelfSpace, customersPerDay, highestPriceFraction, patience};
}

export function shelfCapacityOf(config: ShopConfig, state: ShopState): number {
    return config.shelfCapacity + upgradeTotalsOf(config, state).shelfSpace;
}

export function knownUpgradesOf(config: ShopConfig, names: readonly string[]): string[] {
    return names.filter((name, index) => upgradeNamed(config, name) !== NOT_LISTED && names.indexOf(name) === index);
}

function requireListedUpgrade(config: ShopConfig, upgradeOrUndefined: string | undefined, owner: string): void {
    if (upgradeOrUndefined !== undefined && upgradeNamed(config, upgradeOrUndefined) === NOT_LISTED) {
        throw new Error(`${CONFIG_FILE}: ${owner} requires "${upgradeOrUndefined}", which is not in upgrades`);
    }
}

export function requireValidUpgrades(config: ShopConfig): void {
    config.upgrades.forEach((upgrade, index) => {
        if (upgradeNamed(config, upgrade.name) !== index) throw new Error(`${CONFIG_FILE}: upgrade "${upgrade.name}" is listed twice`);
        if (upgrade.requires === upgrade.name) throw new Error(`${CONFIG_FILE}: upgrade "${upgrade.name}" requires itself`);
        requireListedUpgrade(config, upgrade.requires, `upgrade "${upgrade.name}"`);
    });
    for (const item of config.items) requireListedUpgrade(config, item.requires, `item "${item.name}"`);
    for (const kind of config.customerKinds) requireListedUpgrade(config, kind.requires, `customer kind "${kind.name}"`);
}
