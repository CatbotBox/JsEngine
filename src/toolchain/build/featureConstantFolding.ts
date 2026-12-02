import * as ts from "typescript";

const BOOLEAN_TYPEOF = "boolean";
const EQUALITY_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken]);
const INEQUALITY_OPERATORS: ReadonlySet<ts.SyntaxKind> = new Set([ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

function foldedTypeofComparison(comparison: ts.BinaryExpression, values: ReadonlyMap<string, boolean>): boolean | undefined {
    const operator = comparison.operatorToken.kind;
    const negated = INEQUALITY_OPERATORS.has(operator);
    if (!negated && !EQUALITY_OPERATORS.has(operator)) return undefined;
    const [typeOf, literal] = ts.isTypeOfExpression(comparison.left) ? [comparison.left, comparison.right] : [comparison.right, comparison.left];
    if (!ts.isTypeOfExpression(typeOf) || !ts.isIdentifier(typeOf.expression) || !ts.isStringLiteralLike(literal)) return undefined;
    if (!values.has(typeOf.expression.text)) return undefined;
    const equal = literal.text === BOOLEAN_TYPEOF;
    return negated ? !equal : equal;
}

export function foldedValue(expression: ts.Expression, values: ReadonlyMap<string, boolean>): boolean | undefined {
    if (ts.isParenthesizedExpression(expression)) return foldedValue(expression.expression, values);
    if (ts.isIdentifier(expression)) return values.get(expression.text);
    if (expression.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (expression.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isPrefixUnaryExpression(expression) && expression.operator === ts.SyntaxKind.ExclamationToken) {
        const operand = foldedValue(expression.operand, values);
        return operand === undefined ? undefined : !operand;
    }
    if (ts.isConditionalExpression(expression)) {
        const condition = foldedValue(expression.condition, values);
        if (condition === undefined) return undefined;
        return foldedValue(condition ? expression.whenTrue : expression.whenFalse, values);
    }
    if (!ts.isBinaryExpression(expression)) return undefined;
    const operator = expression.operatorToken.kind;
    if (operator === ts.SyntaxKind.AmpersandAmpersandToken) {
        const left = foldedValue(expression.left, values);
        return left === true ? foldedValue(expression.right, values) : left;
    }
    if (operator === ts.SyntaxKind.BarBarToken) {
        const left = foldedValue(expression.left, values);
        return left === false ? foldedValue(expression.right, values) : left;
    }
    return foldedTypeofComparison(expression, values);
}
