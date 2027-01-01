import {VisitForm} from "../../../../demo/shopkeeper/generated/resources";
import type {ShopPeople} from "../../../../demo/shopkeeper/generated/resources";
import type {CustomerView, ShopView} from "../shopView";
import {ACCEPT, askFor, REFUSE} from "./shopPolicy";
import type {Answer} from "./shopPolicy";
import {Investing, SkilledPolicy} from "./skilledPolicy";

const HALF = 0.5;

export class BookPolicy extends SkilledPolicy {
    private asked = false;

    public constructor(private readonly people: ShopPeople) {
        super(Investing.BuysUpgrades);
    }

    public override meetCustomer(view: ShopView, customer: CustomerView): void {
        super.meetCustomer(view, customer);
        this.asked = false;
    }

    protected override haggle(view: ShopView, customer: CustomerView): Answer {
        const {lowest, highest} = this.people.manners[customer.manner].limitFraction, standardAsk = Math.floor(customer.listGold * (lowest + highest) * HALF);
        if (this.asked || standardAsk <= customer.offer) return customer.form === VisitForm.Order ? REFUSE : ACCEPT;
        this.asked = true;
        return askFor(standardAsk);
    }
}
