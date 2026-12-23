import type {CustomerView} from "../shopView";

const NONE = 0;
const LAST_TRY = 1;
const FULL_PRICE = 1;

export class SalesLog {
    private customers = NONE;
    private shortTempered = NONE;
    private sales = NONE;
    private takings = NONE;
    private listPrices = NONE;
    private profit = NONE;
    private firstOffer = NONE;
    private firstOffers = NONE;

    public meet(customer: CustomerView): void {
        this.customers++;
        this.firstOffer = customer.offer;
        if (customer.patience === LAST_TRY) this.shortTempered++;
    }

    public sell({listGold}: CustomerView, costGold: number, priceGold: number): void {
        this.sales++;
        this.takings += priceGold;
        this.firstOffers += this.firstOffer;
        this.listPrices += listGold;
        this.profit += priceGold - costGold;
    }

    public payDelivery(extraGold: number): void {
        this.profit -= extraGold;
    }

    public raiseOverFirstOffer(beforeAnySale: number): number {
        return this.sales === NONE ? beforeAnySale : this.takings / this.firstOffers;
    }

    public get profitPerCustomer(): number {
        return this.customers === NONE ? NONE : this.profit / this.customers;
    }

    public get takingsPerCustomer(): number {
        return this.customers === NONE ? NONE : this.takings / this.customers;
    }

    public get shortTemperedShare(): number {
        return this.customers === NONE ? NONE : this.shortTempered / this.customers;
    }

    public get markup(): number {
        return this.sales === NONE ? FULL_PRICE : this.takings / this.listPrices;
    }
}
