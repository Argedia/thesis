export interface SourceLocation {
  line: number;
  column: number;
}

export interface ValidatorProgramAst {
  kind: "validator-program";
  name: string;
  /** Distinguishes an explicitly empty rules block from no rule declaration. */
  hasRulesBlock: boolean;
  rules: ValidatorRule[];
  hooks: ValidatorHook[];
}

export type ValidatorRule =
  | { kind: "size-bound"; structureId: string; min: number | null; max: number | null; location: SourceLocation }
  | { kind: "value-range"; structureId: string; numericOnly: boolean; min: number | null; max: number | null; location: SourceLocation }
  | { kind: "descending-stack"; structureId: string; location: SourceLocation };

export interface ValidatorHook {
  kind: "hook";
  phase: "afterStep" | "onComplete";
  statements: ValidatorStatement[];
  location: SourceLocation;
}

export type ValidatorStatement =
  | AssertStatement
  | FailStatement
  | PassStatement
  | IfStatement
  | ForOfStatement;

export interface AssertStatement {
  kind: "assert";
  condition: ValidatorExpression;
  message: ValidatorExpression | null;
  location: SourceLocation;
}

export interface FailStatement {
  kind: "fail";
  message: ValidatorExpression | null;
  location: SourceLocation;
}

export interface PassStatement {
  kind: "pass";
  location: SourceLocation;
}

export interface IfStatement {
  kind: "if";
  condition: ValidatorExpression;
  thenBody: ValidatorStatement[];
  elseBody: ValidatorStatement[] | null;
  location: SourceLocation;
}

export interface ForOfStatement {
  kind: "for-of";
  itemName: string;
  source: ValidatorExpression;
  body: ValidatorStatement[];
  location: SourceLocation;
}

export type ValidatorExpression =
  | LiteralExpression
  | ArrayExpression
  | IdentifierExpression
  | MemberExpression
  | CallExpression
  | UnaryExpression
  | BinaryExpression;

export interface LiteralExpression {
  kind: "literal";
  value: string | number | boolean | null;
  location: SourceLocation;
}

export interface ArrayExpression {
  kind: "array";
  elements: ValidatorExpression[];
  location: SourceLocation;
}

export interface IdentifierExpression {
  kind: "identifier";
  name: string;
  location: SourceLocation;
}

export interface MemberExpression {
  kind: "member";
  object: ValidatorExpression;
  property: string;
  location: SourceLocation;
}

export interface CallExpression {
  kind: "call";
  callee: ValidatorExpression;
  args: ValidatorExpression[];
  location: SourceLocation;
}

export interface UnaryExpression {
  kind: "unary";
  operator: "!";
  operand: ValidatorExpression;
  location: SourceLocation;
}

export interface BinaryExpression {
  kind: "binary";
  operator: "||" | "&&" | "==" | "!=" | ">" | ">=" | "<" | "<=";
  left: ValidatorExpression;
  right: ValidatorExpression;
  location: SourceLocation;
}

export class LevelScriptSyntaxError extends Error {
  public constructor(
    message: string,
    public readonly location: SourceLocation
  ) {
    super(`${message} (${location.line}:${location.column})`);
    this.name = "LevelScriptSyntaxError";
  }
}
