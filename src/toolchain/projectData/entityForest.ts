export interface EntityNode<T> {
    readonly entity: T;
    readonly children: readonly EntityNode<T>[];
}

export type EntityTest<T> = (entity: T) => boolean;

export function forestWith<T>(nodes: readonly EntityNode<T>[], isWanted: EntityTest<T>): EntityNode<T>[] {
    return nodes.flatMap(node => {
        const children = forestWith(node.children, isWanted);
        return children.length > 0 || isWanted(node.entity) ? [{entity: node.entity, children}] : [];
    });
}
