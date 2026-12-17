type DecimalValue = { kind: 'decimal'; units: bigint; scale: number };
type TimeValue = { kind: 'timestamp'; millis: bigint };
type Value = string | boolean | bigint | null | DecimalValue | TimeValue | Record<string, unknown>;

const MAX_I128 = (BigInt(1) << BigInt(127)) - BigInt(1);
const MIN_I128 = -(BigInt(1) << BigInt(127));

function checked(units: bigint): bigint {
  if (units < MIN_I128 || units > MAX_I128) throw new Error('Numeric overflow');
  return units;
}

function decimal(value: Value): DecimalValue | null {
  if (typeof value === 'bigint') return { kind: 'decimal', units: value, scale: 0 };
  if (value && typeof value === 'object' && 'kind' in value && value.kind === 'decimal') {
    return value as DecimalValue;
  }
  return null;
}

function aligned(left: Value, right: Value): { left: bigint; right: bigint; scale: number; decimal: boolean } | null {
  const a = decimal(left);
  const b = decimal(right);
  if (!a || !b) return null;
  const bothIntegers = typeof left === 'bigint' && typeof right === 'bigint';
  const bothDecimals = typeof left !== 'bigint' && typeof right !== 'bigint'
    && a.scale === b.scale;
  if (!bothIntegers && !bothDecimals) return null;
  return { left: a.units, right: b.units, scale: a.scale, decimal: bothDecimals };
}

function numericResult(units: bigint, scale: number, asDecimal: boolean): Value {
  return asDecimal ? { kind: 'decimal', units: checked(units), scale } : checked(units);
}

function timestamps(left: Value, right: Value): { left: bigint; right: bigint } | null {
  if (left && right && typeof left === 'object' && typeof right === 'object'
    && 'kind' in left && 'kind' in right
    && left.kind === 'timestamp' && right.kind === 'timestamp') {
    return { left: (left as TimeValue).millis, right: (right as TimeValue).millis };
  }
  return null;
}

function plainValue(input: unknown): Value {
  if (input === null || typeof input === 'string' || typeof input === 'boolean') return input as Value;
  if (typeof input === 'number' && Number.isSafeInteger(input)) return BigInt(input);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Unsupported value');
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length !== 1) return input as Record<string, unknown>;
  const [kind, inner] = entries[0];
  if (kind === 'Bool' && typeof inner === 'boolean') return inner;
  if (kind === 'Text' && typeof inner === 'string') return inner;
  if (kind === 'Integer' && ((typeof inner === 'number' && Number.isSafeInteger(inner))
    || (typeof inner === 'string' && /^-?\d+$/.test(inner)))) return BigInt(inner);
  if (kind === 'Timestamp' && ((typeof inner === 'number' && Number.isSafeInteger(inner) && inner >= 0)
    || (typeof inner === 'string' && /^\d+$/.test(inner)))) {
    return { kind: 'timestamp', millis: BigInt(inner) };
  }
  if (kind === 'Decimal' && inner && typeof inner === 'object') {
    const held = inner as { units?: unknown; scale?: unknown };
    if (typeof held.units === 'string' && /^-?\d+$/.test(held.units)
      && typeof held.scale === 'number' && Number.isInteger(held.scale)
      && held.scale >= 0 && held.scale <= 30) {
      return { kind: 'decimal', units: checked(BigInt(held.units)), scale: held.scale };
    }
  }
  if (kind === 'Enumeration' && inner && typeof inner === 'object'
    && typeof (inner as { variant?: unknown }).variant === 'string') {
    return (inner as { variant: string }).variant;
  }
  if (kind === 'Record' && inner && typeof inner === 'object'
    && Array.isArray((inner as { fields?: unknown }).fields)) {
    const fields: Record<string, unknown> = Object.create(null);
    for (const entry of (inner as { fields: unknown[] }).fields) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string') {
        throw new Error('Invalid record');
      }
      fields[entry[0]] = entry[1];
    }
    return fields;
  }
  if (kind === 'Optional' && inner && typeof inner === 'object' && 'item' in inner) {
    const item = (inner as { item: unknown }).item;
    return item === null ? null : plainValue(item);
  }
  return input as Record<string, unknown>;
}

function expressionValue(expression: unknown, row: Record<string, unknown>, depth = 0): Value {
  if (depth > 64) throw new Error('Expression is too deep');
  if (!expression || typeof expression !== 'object' || Array.isArray(expression)) throw new Error('Invalid expression');
  const node = expression as Record<string, any>;
  if ('Literal' in node) return plainValue(node.Literal);
  if (node.Bound === 'record') return row;
  if (node.Field) {
    const base = expressionValue(node.Field.base, row, depth + 1);
    if (!base || typeof base !== 'object' || !(node.Field.field in base)) throw new Error('Missing field');
    if ('kind' in base && (base.kind === 'decimal' || base.kind === 'timestamp')) {
      throw new Error('A scalar has no record field');
    }
    return plainValue((base as Record<string, unknown>)[node.Field.field]);
  }
  if (node.Unary) {
    const operand = expressionValue(node.Unary.operand, row, depth + 1);
    if (node.Unary.op === 'Not' && typeof operand === 'boolean') return !operand;
    if (node.Unary.op === 'Negate') {
      const number = decimal(operand);
      if (number) return numericResult(-number.units, number.scale, typeof operand !== 'bigint');
    }
  }
  if (node.Binary) {
    const left = expressionValue(node.Binary.left, row, depth + 1);
    const right = expressionValue(node.Binary.right, row, depth + 1);
    const numbers = aligned(left, right);
    const times = timestamps(left, right);
    switch (node.Binary.op) {
      case 'Equal':
        if (numbers) return numbers.left === numbers.right;
        if (times) return times.left === times.right;
        if (left !== null && typeof left === 'object' || right !== null && typeof right === 'object') break;
        return left === right;
      case 'NotEqual':
        if (numbers) return numbers.left !== numbers.right;
        if (times) return times.left !== times.right;
        if (left !== null && typeof left === 'object' || right !== null && typeof right === 'object') break;
        return left !== right;
      case 'And': if (typeof left === 'boolean' && typeof right === 'boolean') return left && right; break;
      case 'Or': if (typeof left === 'boolean' && typeof right === 'boolean') return left || right; break;
      case 'Less': if (typeof left === 'string' && typeof right === 'string') return left < right;
        if (numbers) return numbers.left < numbers.right;
        if (times) return times.left < times.right; break;
      case 'LessOrEqual': if (typeof left === 'string' && typeof right === 'string') return left <= right;
        if (numbers) return numbers.left <= numbers.right;
        if (times) return times.left <= times.right; break;
      case 'Greater': if (typeof left === 'string' && typeof right === 'string') return left > right;
        if (numbers) return numbers.left > numbers.right;
        if (times) return times.left > times.right; break;
      case 'GreaterOrEqual': if (typeof left === 'string' && typeof right === 'string') return left >= right;
        if (numbers) return numbers.left >= numbers.right;
        if (times) return times.left >= times.right; break;
      case 'Add': if (numbers) return numericResult(numbers.left + numbers.right, numbers.scale, numbers.decimal); break;
      case 'Subtract': if (numbers) return numericResult(numbers.left - numbers.right, numbers.scale, numbers.decimal); break;
      case 'Multiply': {
        const a = decimal(left);
        const b = decimal(right);
        if (a && b && a.scale + b.scale <= 30
          && (typeof left === 'bigint') === (typeof right === 'bigint')) {
          return numericResult(a.units * b.units, a.scale + b.scale,
            typeof left !== 'bigint' || typeof right !== 'bigint');
        }
        break;
      }
      case 'Divide': {
        const a = decimal(left);
        const b = decimal(right);
        if (a && b && b.units !== BigInt(0) && typeof left === 'bigint' && typeof right === 'bigint') {
          return numericResult(a.units / b.units, 0, false);
        }
        if (a && b && b.units !== BigInt(0) && typeof left !== 'bigint'
          && typeof right !== 'bigint' && a.scale === b.scale) {
          const dividend = checked(a.units * (BigInt(10) ** BigInt(a.scale)));
          if (dividend % b.units === BigInt(0)) return numericResult(dividend / b.units, a.scale, true);
        }
        break;
      }
      case 'Remainder': if (numbers && !numbers.decimal && numbers.right !== BigInt(0)) {
        return numericResult(numbers.left % numbers.right, 0, false);
      } break;
    }
  }
  if (node.If) {
    const condition = expressionValue(node.If.condition, row, depth + 1);
    if (typeof condition !== 'boolean') throw new Error('Nonboolean condition');
    return expressionValue(condition ? node.If.then_branch : node.If.else_branch, row, depth + 1);
  }
  throw new Error('Unsupported expression');
}

export function visibleForRecord(
  rules: Array<{ InStates?: { workflow: string; states: string[] }; WhenValue?: unknown }>,
  row: Record<string, unknown>,
  workflowStateFields: Record<string, string>,
): boolean {
  try {
    return rules.every((rule) => {
      if (rule.InStates) {
        const field = workflowStateFields[rule.InStates.workflow];
        return Boolean(field && rule.InStates.states.includes(String(plainValue(row[field]))));
      }
      if (rule.WhenValue) return expressionValue(rule.WhenValue, row) === true;
      return true;
    });
  } catch {
    return false;
  }
}
