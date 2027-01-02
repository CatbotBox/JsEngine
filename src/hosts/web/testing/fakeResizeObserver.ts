export class FakeResizeObservers {
    public readonly observers = new Set<FakeResizeObserver>();
    public readonly constructorOfPage = this.observerClass();

    public elementsLaidOut(): void {
        for (const observer of [...this.observers]) observer.changed();
    }

    public get observed(): unknown[] {
        return [...this.observers].flatMap(observer => [...observer.elements]);
    }

    private observerClass(): typeof ResizeObserver {
        const observers = this.observers;
        return class extends FakeResizeObserver {
            public constructor(changed: () => void) {
                super(changed, observers);
            }
        } as unknown as typeof ResizeObserver;
    }
}

class FakeResizeObserver {
    public readonly elements: unknown[] = [];

    public constructor(public readonly changed: () => void, private readonly observers: Set<FakeResizeObserver>) {
        observers.add(this);
    }

    public observe(element: unknown): void {
        this.elements.push(element);
    }

    public disconnect(): void {
        this.observers.delete(this);
    }
}
