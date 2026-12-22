export type FormulaType =
  | 'bool'
  | 'int'
  | 'decimal'
  | 'text'
  | 'timestamp'
  | 'identity'
  | 'hash'
  | 'list'
  | 'record'
  | 'null'
  | 'unknown';

export interface FormulaFieldDef {
  name: string;
  type: string;
}

export interface FormulaCollectionDef {
  name: string;
  fields: FormulaFieldDef[];
}

export interface FormulaTypeDef {
  name: string;
  kind?: string;
  fields?: FormulaFieldDef[];
}

export interface FormulaSchemaContext {
  collections: FormulaCollectionDef[];
  types?: FormulaTypeDef[];
  expectedType?: FormulaType;
}

export interface FormulaFault {
  message: string;
  fix: string;
  start: number;
  end: number;
}

interface Token {
  kind:
    | 'number'
    | 'string'
    | 'ident'
    | 'op'
    | 'paren'
    | 'bracket'
    | 'dot'
    | 'comma'
    | 'question'
    | 'colon'
    | 'arrow'
    | 'eof';
  value: string;
  start: number;
  end: number;
}

export type FormulaAst =
  | { kind: 'literal'; valueType: FormulaType; value: unknown; start: number; end: number }
  | { kind: 'ident'; name: string; start: number; end: number }
  | { kind: 'member'; object: FormulaAst; property: string; propStart: number; start: number; end: number }
  | { kind: 'list'; items: FormulaAst[]; start: number; end: number }
  | { kind: 'unary'; op: '!' | '-'; expr: FormulaAst; start: number; end: number }
  | { kind: 'binary'; op: string; left: FormulaAst; right: FormulaAst; start: number; end: number }
  | { kind: 'ternary'; cond: FormulaAst; thenExpr: FormulaAst; elseExpr: FormulaAst; start: number; end: number }
  | { kind: 'lambda'; params: string[]; body: FormulaAst; start: number; end: number }
  | { kind: 'call'; callee: string; args: FormulaAst[]; start: number; end: number };

const FORBIDDEN_KEYWORDS = new Set([
  'eval',
  'Function',
  'window',
  'process',
  'require',
  'import',
  'new',
  'this',
  'while',
  'for',
]);

const MAX_EVAL_STEPS = 10_000;

export function mapBlueprintFieldType(rawType: string, schema?: FormulaSchemaContext): FormulaType {
  const t = rawType.trim().toLowerCase();
  if (t === 'bool' || t === 'boolean') return 'bool';
  if (t === 'int' || t === 'integer' || t === 'u64' || t === 'i128') return 'int';
  if (t === 'decimal' || t === 'fixed') return 'decimal';
  if (t === 'string' || t === 'text' || t === 'enum' || t === 'enumeration') return 'text';
  if (t === 'timestamp' || t === 'date') return 'timestamp';
  if (t === 'identity' || t === 'address') return 'identity';
  if (t === 'hash' || t === 'bytes32' || t === 'bytes') return 'hash';
  if (t === 'list' || t === 'array' || t.startsWith('list<')) return 'list';
  if (t === 'record' || t === 'ref' || t === 'reference' || t === 'map' || t === 'sum' || t.startsWith('reference(')) return 'record';
  if (schema?.types) {
    const declared = schema.types.find((td) => td.name.toLowerCase() === t);
    if (declared) {
      const k = (declared.kind ?? '').toLowerCase();
      if (k === 'enum' || k === 'enumeration') return 'text';
      return 'record';
    }
  }
  if (schema?.collections.some((c) => c.name.toLowerCase() === t)) {
    return 'record';
  }
  return 'unknown';
}

function tokenize(input: string): { tokens: Token[]; fault?: FormulaFault } {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Two-character operators
    const two = input.slice(i, i + 2);
    if (two === '=>' ) {
      tokens.push({ kind: 'arrow', value: two, start: i, end: i + 2 });
      i += 2;
      continue;
    }
    if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '<=' || two === '>=') {
      tokens.push({ kind: 'op', value: two, start: i, end: i + 2 });
      i += 2;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ kind: 'paren', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === '[' || ch === ']') {
      tokens.push({ kind: 'bracket', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === '.') {
      tokens.push({ kind: 'dot', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === '?') {
      tokens.push({ kind: 'question', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if (ch === ':') {
      tokens.push({ kind: 'colon', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }
    if ('+-*/%<>!'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch, start: i, end: i + 1 });
      i += 1;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      let str = '';
      let closed = false;
      while (i < input.length) {
        if (input[i] === '\\' && i + 1 < input.length) {
          str += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          closed = true;
          i += 1;
          break;
        }
        str += input[i];
        i += 1;
      }
      if (!closed) {
        return {
          tokens,
          fault: {
            message: `Unclosed string literal starting at character ${start + 1}.`,
            fix: `Add a closing ${quote} quote.`,
            start,
            end: input.length,
          },
        };
      }
      tokens.push({ kind: 'string', value: str, start, end: i });
      continue;
    }

    // Number literal
    if (/[0-9]/.test(ch)) {
      const start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === '.' && !hasDot && /[0-9]/.test(input[i + 1] ?? '')))) {
        if (input[i] === '.') hasDot = true;
        i += 1;
      }
      tokens.push({ kind: 'number', value: input.slice(start, i), start, end: i });
      continue;
    }

    // Identifier
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i])) {
        i += 1;
      }
      const ident = input.slice(start, i);
      if (FORBIDDEN_KEYWORDS.has(ident)) {
        return {
          tokens,
          fault: {
            message: `Imperative keyword "${ident}" is not allowed in Blueprint formulas.`,
            fix: 'Use declarative expressions, field references, and built-in Blueprint functions.',
            start,
            end: i,
          },
        };
      }
      tokens.push({ kind: 'ident', value: ident, start, end: i });
      continue;
    }

    return {
      tokens,
      fault: {
        message: `Unexpected character "${ch}" at position ${i + 1}.`,
        fix: 'Remove or replace the unsupported symbol.',
        start: i,
        end: i + 1,
      },
    };
  }

  tokens.push({ kind: 'eof', value: '', start: input.length, end: input.length });
  return { tokens };
}

export function parseFormula(input: string): { ast?: FormulaAst; fault?: FormulaFault } {
  const { tokens, fault } = tokenize(input);
  if (fault) return { fault };
  let pos = 0;

  const peek = () => tokens[pos] ?? tokens[tokens.length - 1];
  const next = () => {
    const t = peek();
    if (t.kind !== 'eof') pos += 1;
    return t;
  };

  function parseExpr(): FormulaAst {
    return parseTernary();
  }

  function parseTernary(): FormulaAst {
    const cond = parseOr();
    if (peek().kind === 'question') {
      next();
      const thenExpr = parseExpr();
      if (peek().kind !== 'colon') {
        const t = peek();
        throw {
          message: 'Expected ":" in conditional expression.',
          fix: 'Provide both branches: condition ? whenTrue : whenFalse.',
          start: t.start,
          end: Math.max(t.end, t.start + 1),
        } satisfies FormulaFault;
      }
      next();
      const elseExpr = parseExpr();
      return { kind: 'ternary', cond, thenExpr, elseExpr, start: cond.start, end: elseExpr.end };
    }
    return cond;
  }

  function parseOr(): FormulaAst {
    let left = parseAnd();
    while (peek().kind === 'op' && peek().value === '||') {
      const op = next().value;
      const right = parseAnd();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseAnd(): FormulaAst {
    let left = parseEq();
    while (peek().kind === 'op' && peek().value === '&&') {
      const op = next().value;
      const right = parseEq();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseEq(): FormulaAst {
    let left = parseRel();
    while (peek().kind === 'op' && (peek().value === '==' || peek().value === '!=')) {
      const op = next().value;
      const right = parseRel();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseRel(): FormulaAst {
    let left = parseAdd();
    while (peek().kind === 'op' && ['<', '<=', '>', '>='].includes(peek().value)) {
      const op = next().value;
      const right = parseAdd();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseAdd(): FormulaAst {
    let left = parseMul();
    while (peek().kind === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = next().value;
      const right = parseMul();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseMul(): FormulaAst {
    let left = parseUnary();
    while (peek().kind === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const op = next().value;
      const right = parseUnary();
      left = { kind: 'binary', op, left, right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseUnary(): FormulaAst {
    if (peek().kind === 'op' && (peek().value === '!' || peek().value === '-')) {
      const opTok = next();
      const expr = parseUnary();
      return { kind: 'unary', op: opTok.value as '!' | '-', expr, start: opTok.start, end: expr.end };
    }
    return parsePostfix();
  }

  function parsePostfix(): FormulaAst {
    let expr = parsePrimary();
    while (peek().kind === 'dot') {
      next();
      const prop = peek();
      if (prop.kind !== 'ident') {
        throw {
          message: 'Expected a field name after ".".',
          fix: 'Specify a valid field name after the dot operator.',
          start: prop.start,
          end: Math.max(prop.end, prop.start + 1),
        } satisfies FormulaFault;
      }
      next();
      expr = { kind: 'member', object: expr, property: prop.value, propStart: prop.start, start: expr.start, end: prop.end };
    }
    return expr;
  }

  function tryParseLambda(): FormulaAst | null {
    const savePos = pos;
    if (peek().kind !== 'paren') return null;
    const open = next();
    const params: string[] = [];
    if (peek().kind !== 'paren' || peek().value !== ')') {
      while (true) {
        if (peek().kind !== 'ident') {
          pos = savePos;
          return null;
        }
        params.push(next().value);
        if (peek().kind === 'comma') {
          next();
          continue;
        }
        break;
      }
    }
    if (peek().kind !== 'paren' || peek().value !== ')') {
      pos = savePos;
      return null;
    }
    next();
    if (peek().kind !== 'arrow') {
      pos = savePos;
      return null;
    }
    next();
    const body = parseExpr();
    return { kind: 'lambda', params, body, start: open.start, end: body.end };
  }

  function parsePrimary(): FormulaAst {
    const t = peek();
    if (t.kind === 'paren' && t.value === '(') {
      const lambda = tryParseLambda();
      if (lambda) return lambda;
      next();
      if (peek().kind === 'paren' && peek().value === ')') {
        throw {
          message: 'Empty parentheses "()" are not a valid expression.',
          fix: 'Place an expression inside the parentheses.',
          start: t.start,
          end: peek().end,
        } satisfies FormulaFault;
      }
      const inner = parseExpr();
      if (peek().kind !== 'paren' || peek().value !== ')') {
        throw {
          message: 'Unclosed parenthesis "(".',
          fix: 'Add a matching ")" to close the group.',
          start: t.start,
          end: inner.end,
        } satisfies FormulaFault;
      }
      next();
      return inner;
    }

    if (t.kind === 'bracket' && t.value === '[') {
      next();
      const items: FormulaAst[] = [];
      if (!(peek().kind === 'bracket' && peek().value === ']')) {
        while (true) {
          items.push(parseExpr());
          if (peek().kind === 'comma') {
            next();
            continue;
          }
          break;
        }
      }
      if (peek().kind !== 'bracket' || peek().value !== ']') {
        throw {
          message: 'Unclosed list literal "[".',
          fix: 'Add a matching "]" to close the list.',
          start: t.start,
          end: peek().start,
        } satisfies FormulaFault;
      }
      const close = next();
      return { kind: 'list', items, start: t.start, end: close.end };
    }

    if (t.kind === 'number') {
      next();
      const isDecimal = t.value.includes('.');
      return {
        kind: 'literal',
        valueType: isDecimal ? 'decimal' : 'int',
        value: Number(t.value),
        start: t.start,
        end: t.end,
      };
    }

    if (t.kind === 'string') {
      next();
      return { kind: 'literal', valueType: 'text', value: t.value, start: t.start, end: t.end };
    }

    if (t.kind === 'ident') {
      next();
      if (t.value === 'true' || t.value === 'false') {
        return { kind: 'literal', valueType: 'bool', value: t.value === 'true', start: t.start, end: t.end };
      }
      if (t.value === 'null') {
        return { kind: 'literal', valueType: 'null', value: null, start: t.start, end: t.end };
      }
      if (peek().kind === 'paren' && peek().value === '(') {
        next();
        const args: FormulaAst[] = [];
        if (!(peek().kind === 'paren' && peek().value === ')')) {
          while (true) {
            args.push(parseExpr());
            if (peek().kind === 'comma') {
              next();
              continue;
            }
            break;
          }
        }
        if (peek().kind !== 'paren' || peek().value !== ')') {
          throw {
            message: `Unclosed call to "${t.value}(".`,
            fix: 'Add a closing ")" after the function arguments.',
            start: t.start,
            end: peek().start,
          } satisfies FormulaFault;
        }
        const close = next();
        return { kind: 'call', callee: t.value, args, start: t.start, end: close.end };
      }
      return { kind: 'ident', name: t.value, start: t.start, end: t.end };
    }

    if (t.kind === 'paren' && t.value === ')') {
      throw {
        message: 'Unexpected closing parenthesis ")".',
        fix: 'Remove the extra ")" or add a matching "(".',
        start: t.start,
        end: t.end,
      } satisfies FormulaFault;
    }

    throw {
      message: t.kind === 'eof' ? 'Unexpected end of expression.' : `Unexpected token "${t.value}".`,
      fix: 'Complete the expression with a literal, field path, or function call.',
      start: t.start,
      end: Math.max(t.end, t.start + 1),
    } satisfies FormulaFault;
  }

  try {
    const ast = parseExpr();
    if (peek().kind !== 'eof') {
      const extra = peek();
      return {
        fault: {
          message: `Unexpected trailing token "${extra.value}".`,
          fix: 'Join expressions with an operator such as "&&", "||", or "==".',
          start: extra.start,
          end: extra.end,
        },
      };
    }
    return { ast };
  } catch (err) {
    return { fault: err as FormulaFault };
  }
}

function isNumeric(t: FormulaType): boolean {
  return t === 'int' || t === 'decimal' || t === 'timestamp';
}

function mergeNumeric(a: FormulaType, b: FormulaType): FormulaType {
  if (a === 'decimal' || b === 'decimal') return 'decimal';
  if (a === 'timestamp' || b === 'timestamp') return 'timestamp';
  return 'int';
}

export function typecheckFormula(
  ast: FormulaAst,
  schema: FormulaSchemaContext
): { valid: boolean; inferredType: FormulaType; faults: FormulaFault[] } {
  const faults: FormulaFault[] = [];
  const collectionMap = new Map<string, Map<string, FormulaType>>();
  for (const col of schema.collections) {
    const fields = new Map<string, FormulaType>();
    for (const f of col.fields) {
      fields.set(f.name, mapBlueprintFieldType(f.type, schema));
    }
    collectionMap.set(col.name, fields);
  }

  const builtinEnv = new Map<string, FormulaType>([
    ['record', 'record'],
    ['actor', 'record'],
    ['subject', 'identity'],
    ['purpose', 'text'],
    ['amount', 'decimal'],
    ['limit', 'decimal'],
    ['items', 'list'],
    ['entries', 'list'],
    ['deadline', 'timestamp'],
  ]);

  function infer(node: FormulaAst, localEnv: Map<string, FormulaType>): FormulaType {
    switch (node.kind) {
      case 'literal':
        return node.valueType;
      case 'ident': {
        if (localEnv.has(node.name)) return localEnv.get(node.name)!;
        if (collectionMap.has(node.name)) return 'record';
        if (builtinEnv.has(node.name)) return builtinEnv.get(node.name)!;
        return 'unknown';
      }
      case 'list':
        for (const item of node.items) infer(item, localEnv);
        return 'list';
      case 'member': {
        if (node.object.kind === 'ident') {
          const colFields = collectionMap.get(node.object.name);
          if (colFields) {
            if (!colFields.has(node.property)) {
              const available = [...colFields.keys()].slice(0, 6).join(', ');
              faults.push({
                message: `Collection "${node.object.name}" has no field "${node.property}".`,
                fix: available ? `Use an existing field (${available}).` : `Add "${node.property}" to "${node.object.name}" in Data schema.`,
                start: node.propStart,
                end: node.end,
              });
              return 'unknown';
            }
            return colFields.get(node.property)!;
          }
          if (node.object.name === 'record' && schema.collections.length === 1) {
            const onlyFields = collectionMap.get(schema.collections[0].name);
            if (onlyFields && !onlyFields.has(node.property)) {
              faults.push({
                message: `Record "${schema.collections[0].name}" has no field "${node.property}".`,
                fix: `Use an existing field (${[...onlyFields.keys()].slice(0, 6).join(', ')}).`,
                start: node.propStart,
                end: node.end,
              });
              return 'unknown';
            }
            if (onlyFields?.has(node.property)) return onlyFields.get(node.property)!;
          }
          if (node.object.name === 'actor') {
            if (node.property === 'role') return 'text';
            if (node.property === 'id' || node.property === 'address') return 'identity';
          }
        }
        infer(node.object, localEnv);
        return 'unknown';
      }
      case 'unary': {
        const inner = infer(node.expr, localEnv);
        if (node.op === '!') {
          if (inner !== 'bool' && inner !== 'unknown') {
            faults.push({
              message: `Logical negation "!" requires a boolean operand, got ${inner}.`,
              fix: 'Compare the value to produce a boolean before negating.',
              start: node.start,
              end: node.end,
            });
          }
          return 'bool';
        }
        if (!isNumeric(inner) && inner !== 'unknown') {
          faults.push({
            message: `Unary "-" requires a numeric operand, got ${inner}.`,
            fix: 'Apply "-" only to integer or decimal expressions.',
            start: node.start,
            end: node.end,
          });
        }
        return inner === 'unknown' ? 'int' : inner;
      }
      case 'binary': {
        const lt = infer(node.left, localEnv);
        const rt = infer(node.right, localEnv);
        if (node.op === '&&' || node.op === '||') {
          if ((lt !== 'bool' && lt !== 'unknown') || (rt !== 'bool' && rt !== 'unknown')) {
            faults.push({
              message: `Operator "${node.op}" requires boolean operands.`,
              fix: 'Ensure both sides evaluate to true/false.',
              start: node.start,
              end: node.end,
            });
          }
          return 'bool';
        }
        if (node.op === '==' || node.op === '!=') {
          if (lt !== 'unknown' && rt !== 'unknown' && lt !== rt && !(isNumeric(lt) && isNumeric(rt)) && lt !== 'null' && rt !== 'null') {
            faults.push({
              message: `Cannot compare ${lt} with ${rt} using "${node.op}".`,
              fix: 'Compare values of matching types.',
              start: node.start,
              end: node.end,
            });
          }
          return 'bool';
        }
        if (['<', '<=', '>', '>='].includes(node.op)) {
          const validPair =
            lt === 'unknown' ||
            rt === 'unknown' ||
            (isNumeric(lt) && isNumeric(rt)) ||
            (lt === 'text' && rt === 'text');
          if (!validPair) {
            faults.push({
              message: `Ordering "${node.op}" is invalid between ${lt} and ${rt}.`,
              fix: 'Compare compatible numeric, timestamp, or text values.',
              start: node.start,
              end: node.end,
            });
          }
          return 'bool';
        }
        if (node.op === '+') {
          if (lt === 'text' && rt === 'text') return 'text';
          if ((isNumeric(lt) || lt === 'unknown') && (isNumeric(rt) || rt === 'unknown')) {
            return lt === 'unknown' && rt === 'unknown' ? 'unknown' : mergeNumeric(lt === 'unknown' ? rt : lt, rt === 'unknown' ? lt : rt);
          }
          faults.push({
            message: `Operator "+" cannot combine ${lt} and ${rt}.`,
            fix: 'Add two numbers or concatenate two text strings.',
            start: node.start,
            end: node.end,
          });
          return 'unknown';
        }
        if (['-', '*', '/', '%'].includes(node.op)) {
          if ((node.op === '/' || node.op === '%') && node.right.kind === 'literal' && node.right.value === 0) {
            faults.push({
              message: 'Division or modulo by zero is forbidden.',
              fix: 'Use a non-zero divisor.',
              start: node.right.start,
              end: node.right.end,
            });
          }
          if ((!isNumeric(lt) && lt !== 'unknown') || (!isNumeric(rt) && rt !== 'unknown')) {
            faults.push({
              message: `Arithmetic "${node.op}" requires numeric operands, got ${lt} and ${rt}.`,
              fix: 'Use integer or decimal operands.',
              start: node.start,
              end: node.end,
            });
            return 'unknown';
          }
          return lt === 'unknown' && rt === 'unknown' ? 'int' : mergeNumeric(lt === 'unknown' ? rt : lt, rt === 'unknown' ? lt : rt);
        }
        return 'unknown';
      }
      case 'ternary': {
        const ct = infer(node.cond, localEnv);
        if (ct !== 'bool' && ct !== 'unknown') {
          faults.push({
            message: `Conditional test must be boolean, got ${ct}.`,
            fix: 'Use a boolean condition before "?".',
            start: node.cond.start,
            end: node.cond.end,
          });
        }
        const tt = infer(node.thenExpr, localEnv);
        const et = infer(node.elseExpr, localEnv);
        return tt !== 'unknown' ? tt : et;
      }
      case 'lambda': {
        const child = new Map(localEnv);
        for (const p of node.params) child.set(p, 'unknown');
        return infer(node.body, child);
      }
      case 'call': {
        switch (node.callee) {
          case 'now':
            if (node.args.length !== 0) {
              faults.push({
                message: '"now()" takes 0 arguments.',
                fix: 'Remove arguments inside now().',
                start: node.start,
                end: node.end,
              });
            }
            return 'timestamp';
          case 'len': {
            if (node.args.length !== 1) {
              faults.push({
                message: '"len(x)" takes exactly 1 argument.',
                fix: 'Pass one list or text expression to len(...).',
                start: node.start,
                end: node.end,
              });
              return 'int';
            }
            const argType = infer(node.args[0], localEnv);
            if (argType !== 'list' && argType !== 'text' && argType !== 'unknown') {
              faults.push({
                message: `"len" expects a list or text value, got ${argType}.`,
                fix: 'Pass a list or text field.',
                start: node.args[0].start,
                end: node.args[0].end,
              });
            }
            return 'int';
          }
          case 'hasConsent':
            if (node.args.length !== 2) {
              faults.push({
                message: '"hasConsent(subject, purpose)" requires 2 arguments.',
                fix: 'Supply both subject and purpose.',
                start: node.start,
                end: node.end,
              });
            }
            node.args.forEach((a) => infer(a, localEnv));
            return 'bool';
          case 'fold': {
            if (node.args.length !== 3) {
              faults.push({
                message: '"fold(list, initial, (acc, item) => expr)" requires 3 arguments.',
                fix: 'Pass a list, an initial accumulator value, and a 2-parameter reducer.',
                start: node.start,
                end: node.end,
              });
              return 'unknown';
            }
            const listType = infer(node.args[0], localEnv);
            if (listType !== 'list' && listType !== 'unknown') {
              faults.push({
                message: `First argument to "fold" must be a list, got ${listType}.`,
                fix: 'Pass a list expression as the first argument.',
                start: node.args[0].start,
                end: node.args[0].end,
              });
            }
            const initType = infer(node.args[1], localEnv);
            if (node.args[2].kind !== 'lambda' || node.args[2].params.length !== 2) {
              faults.push({
                message: 'Third argument to "fold" must be "(acc, item) => body".',
                fix: 'Write a two-argument arrow expression such as (acc, item) => acc + item.value.',
                start: node.args[2].start,
                end: node.args[2].end,
              });
              return initType;
            }
            const lambda = node.args[2];
            const child = new Map(localEnv);
            child.set(lambda.params[0], initType);
            child.set(lambda.params[1], 'record');
            const bodyType = infer(lambda.body, child);
            return initType !== 'unknown' ? initType : bodyType;
          }
          case 'min':
          case 'max':
            if (node.args.length !== 2) {
              faults.push({
                message: `"${node.callee}(a, b)" requires 2 arguments.`,
                fix: `Pass two numeric values to ${node.callee}(a, b).`,
                start: node.start,
                end: node.end,
              });
              return 'decimal';
            }
            return mergeNumeric(infer(node.args[0], localEnv), infer(node.args[1], localEnv));
          case 'abs':
            if (node.args.length !== 1) {
              faults.push({
                message: '"abs(x)" requires 1 argument.',
                fix: 'Pass one numeric expression to abs(x).',
                start: node.start,
                end: node.end,
              });
              return 'decimal';
            }
            return infer(node.args[0], localEnv);
          case 'if':
          case 'coalesce':
          case 'contains':
            node.args.forEach((a) => infer(a, localEnv));
            return node.callee === 'contains' ? 'bool' : 'unknown';
          default:
            faults.push({
              message: `Unknown function "${node.callee}".`,
              fix: 'Use a supported Blueprint function: fold, len, now, hasConsent, min, max, abs, contains, coalesce, if.',
              start: node.start,
              end: node.start + node.callee.length,
            });
            return 'unknown';
        }
      }
    }
  }

  const inferredType = infer(ast, new Map());
  if (schema.expectedType && inferredType !== 'unknown' && inferredType !== schema.expectedType) {
    faults.push({
      message: `Expression evaluates to ${inferredType}, but ${schema.expectedType} is expected.`,
      fix: `Return a ${schema.expectedType} value.`,
      start: ast.start,
      end: ast.end,
    });
  }

  return { valid: faults.length === 0, inferredType, faults };
}

export function buildSampleFormulaEnv(schema: FormulaSchemaContext): Record<string, unknown> {
  const sampleForField = (rawType: string): unknown => {
    switch (mapBlueprintFieldType(rawType, schema)) {
      case 'bool':
        return true;
      case 'int':
        return 10;
      case 'decimal':
        return 100;
      case 'text':
        return 'approved';
      case 'timestamp':
        return 1_700_000_000_000;
      case 'identity':
        return '0x01';
      case 'hash':
        return '0x00';
      case 'list':
        return [];
      default:
        return 'sample';
    }
  };

  const env: Record<string, unknown> = {
    actor: { role: 'auditor', id: '0x01', address: '0x01' },
    subject: '0x01',
    purpose: 'verification',
    amount: 100,
    limit: 500,
    deadline: 1_800_000_000_000,
    items: [{ value: 10 }, { value: 20 }],
    entries: ['a', 'b'],
  };

  const firstRecord: Record<string, unknown> = { status: 'approved', value: 10 };
  for (const col of schema.collections) {
    const rec: Record<string, unknown> = {};
    for (const f of col.fields) {
      const sample = sampleForField(f.type);
      rec[f.name] = sample;
      if (!(f.name in firstRecord)) firstRecord[f.name] = sample;
    }
    env[col.name] = rec;
  }
  env.record = firstRecord;
  return env;
}

export function evaluateFormula(
  ast: FormulaAst,
  env: Record<string, unknown>
): { ok: true; value: unknown } | { ok: false; error: string } {
  let steps = 0;

  function step() {
    steps += 1;
    if (steps > MAX_EVAL_STEPS) {
      throw new Error(`Evaluation exceeded step budget (${MAX_EVAL_STEPS}).`);
    }
  }

  function evalNode(node: FormulaAst, scope: Record<string, unknown>): unknown {
    step();
    switch (node.kind) {
      case 'literal':
        return node.value;
      case 'ident':
        return node.name in scope ? scope[node.name] : undefined;
      case 'list':
        return node.items.map((item) => evalNode(item, scope));
      case 'member': {
        const obj = evalNode(node.object, scope);
        if (obj && typeof obj === 'object') {
          return (obj as Record<string, unknown>)[node.property];
        }
        return undefined;
      }
      case 'unary': {
        const v = evalNode(node.expr, scope);
        return node.op === '!' ? !Boolean(v) : -Number(v ?? 0);
      }
      case 'binary': {
        if (node.op === '&&') return Boolean(evalNode(node.left, scope)) && Boolean(evalNode(node.right, scope));
        if (node.op === '||') return Boolean(evalNode(node.left, scope)) || Boolean(evalNode(node.right, scope));
        const l = evalNode(node.left, scope);
        const r = evalNode(node.right, scope);
        switch (node.op) {
          case '==':
            return l === r;
          case '!=':
            return l !== r;
          case '<':
            return (l as number | string) < (r as number | string);
          case '<=':
            return (l as number | string) <= (r as number | string);
          case '>':
            return (l as number | string) > (r as number | string);
          case '>=':
            return (l as number | string) >= (r as number | string);
          case '+':
            return typeof l === 'string' || typeof r === 'string' ? `${l ?? ''}${r ?? ''}` : Number(l ?? 0) + Number(r ?? 0);
          case '-':
            return Number(l ?? 0) - Number(r ?? 0);
          case '*':
            return Number(l ?? 0) * Number(r ?? 0);
          case '/':
            if (Number(r) === 0) throw new Error('Division by zero.');
            return Number(l ?? 0) / Number(r);
          case '%':
            if (Number(r) === 0) throw new Error('Modulo by zero.');
            return Number(l ?? 0) % Number(r);
          default:
            throw new Error(`Unsupported operator ${node.op}`);
        }
      }
      case 'ternary':
        return evalNode(node.cond, scope) ? evalNode(node.thenExpr, scope) : evalNode(node.elseExpr, scope);
      case 'lambda':
        throw new Error('Lambda expressions can only be passed to fold(...).');
      case 'call': {
        if (node.callee === 'fold') {
          const list = evalNode(node.args[0], scope);
          if (!Array.isArray(list)) throw new Error('fold(...) first argument must evaluate to a list.');
          let acc = evalNode(node.args[1], scope);
          const lambda = node.args[2];
          if (lambda.kind !== 'lambda' || lambda.params.length !== 2) {
            throw new Error('fold(...) requires a (acc, item) => body reducer.');
          }
          for (const item of list) {
            acc = evalNode(lambda.body, {
              ...scope,
              [lambda.params[0]]: acc,
              [lambda.params[1]]: item,
            });
          }
          return acc;
        }
        const args = node.args.map((a) => evalNode(a, scope));
        switch (node.callee) {
          case 'now':
            return 1_700_000_000_000;
          case 'len':
            return Array.isArray(args[0]) || typeof args[0] === 'string' ? args[0].length : 0;
          case 'hasConsent':
            return Boolean(args[0]) && Boolean(args[1]);
          case 'min':
            return Math.min(Number(args[0] ?? 0), Number(args[1] ?? 0));
          case 'max':
            return Math.max(Number(args[0] ?? 0), Number(args[1] ?? 0));
          case 'abs':
            return Math.abs(Number(args[0] ?? 0));
          case 'contains':
            if (Array.isArray(args[0])) return args[0].includes(args[1]);
            if (typeof args[0] === 'string') return args[0].includes(String(args[1] ?? ''));
            return false;
          case 'coalesce':
            return args[0] ?? args[1];
          case 'if':
            return args[0] ? args[1] : args[2];
          default:
            throw new Error(`Unknown function ${node.callee}`);
        }
      }
    }
  }

  try {
    return { ok: true, value: evalNode(ast, env) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function buildFormulaSuggestions(schema: FormulaSchemaContext): string[] {
  const base = [
    'record.status == "approved"',
    'actor.role == "auditor"',
    'amount > 0 && amount <= limit',
    'fold(items, 0, (acc, item) => acc + item.value)',
    'now() <= deadline',
    'hasConsent(subject, purpose)',
    'len(entries) > 0',
  ];
  const dynamic: string[] = [];
  for (const col of schema.collections) {
    for (const f of col.fields.slice(0, 4)) {
      const ft = mapBlueprintFieldType(f.type, schema);
      if (ft === 'int' || ft === 'decimal') {
        dynamic.push(`${col.name}.${f.name} > 0`);
      } else if (ft === 'bool') {
        dynamic.push(`${col.name}.${f.name} == true`);
      } else if (ft === 'text') {
        dynamic.push(`${col.name}.${f.name} != ""`);
      } else {
        dynamic.push(`${col.name}.${f.name}`);
      }
    }
  }
  return Array.from(new Set([...dynamic, ...base]));
}

export function checkAndEvaluateFormula(
  expr: string,
  schema: FormulaSchemaContext
): {
  valid: boolean;
  inferredType?: FormulaType;
  faults: FormulaFault[];
  error?: string;
  evaluated?: { ok: true; value: unknown } | { ok: false; error: string };
} {
  const trimmed = expr.trim();
  if (!trimmed) {
    return { valid: true, faults: [] };
  }
  const parsed = parseFormula(trimmed);
  if (parsed.fault || !parsed.ast) {
    return {
      valid: false,
      faults: parsed.fault ? [parsed.fault] : [],
      error: parsed.fault?.message ?? 'Formula syntax error.',
    };
  }
  const tc = typecheckFormula(parsed.ast, schema);
  if (!tc.valid) {
    return {
      valid: false,
      inferredType: tc.inferredType,
      faults: tc.faults,
      error: tc.faults[0]?.message ?? 'Type check failed.',
    };
  }
  const env = buildSampleFormulaEnv(schema);
  const evaluated = evaluateFormula(parsed.ast, env);
  return {
    valid: true,
    inferredType: tc.inferredType,
    faults: [],
    evaluated,
  };
}
