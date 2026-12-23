import { parseFormula, type FormulaAst } from './blueprint-formula';

/** Convert the Studio document into the serde form accepted by cerulea-blueprint.
 * Every source field must be represented or rejected at its own location.
 */
type JsonObject = Record<string, unknown>;

export class BlueprintConversionError extends Error {
  constructor(readonly path: string, detail: string) {
    super(`${path}: ${detail}`);
    this.name = 'BlueprintConversionError';
  }
}

function object(value: unknown, path: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BlueprintConversionError(path, 'Expected an object.');
  }
  return value as JsonObject;
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new BlueprintConversionError(path, 'Expected an array.');
  return value;
}

function name(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BlueprintConversionError(path, 'Expected a non-empty name.');
  }
  return value.trim();
}

function unsigned(value: unknown, path: string, maximum = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new BlueprintConversionError(path, `Expected a whole number from 0 to ${maximum}.`);
  }
  return value;
}

function onlyKeys(value: JsonObject, path: string, allowed: readonly string[]): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new BlueprintConversionError(`${path}.${key}`, 'This field has no lossless on-chain representation.');
    }
  }
}

function stableJson(value: unknown): string {
  if (typeof value === 'number' && !Number.isFinite(value)) throw new BlueprintConversionError('$', 'Interface numbers must be finite.');
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value as JsonObject)
    .filter(([, nested]) => nested !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, nested]) => `${JSON.stringify(key)}:${stableJson(nested)}`).join(',')}}`;
  const encoded = JSON.stringify(value);
  if (encoded === undefined) throw new BlueprintConversionError('$', 'Cannot encode an undefined interface value.');
  return encoded;
}

function visibilityExpression(source: string, path: string): JsonObject {
  const parsed = parseFormula(source);
  if (!parsed.ast) throw new BlueprintConversionError(path, parsed.fault?.message ?? 'The condition is not a valid formula.');
  const convert = (node: FormulaAst): JsonObject => {
    if (node.kind === 'literal') {
      if (node.valueType === 'bool') return { Literal: { Bool: node.value } };
      if (node.valueType === 'text') return { Literal: { Text: node.value } };
      if (node.valueType === 'int' && Number.isSafeInteger(node.value)) return { Literal: { Integer: node.value } };
    }
    if (node.kind === 'ident') {
      if (node.name === 'record') return { Bound: 'record' };
  return { Field: { base: { Bound: 'record' }, field: node.name } };
    }
    if (node.kind === 'member') return { Field: { base: convert(node.object), field: node.property } };
    if (node.kind === 'unary') return { Unary: { op: node.op === '!' ? 'Not' : 'Negate', operand: convert(node.expr) } };
    if (node.kind === 'binary') {
      const operation: Record<string, string> = { '==': 'Equal', '!=': 'NotEqual', '<': 'Less', '<=': 'LessOrEqual',
        '>': 'Greater', '>=': 'GreaterOrEqual', '&&': 'And', '||': 'Or', '+': 'Add', '-': 'Subtract',
        '*': 'Multiply', '/': 'Divide', '%': 'Remainder' };
      if (operation[node.op]) return { Binary: { op: operation[node.op], left: convert(node.left), right: convert(node.right) } };
    }
    if (node.kind === 'ternary') return { If: { condition: convert(node.cond),
      then_branch: convert(node.thenExpr), else_branch: convert(node.elseExpr) } };
    throw new BlueprintConversionError(path, 'This visibility formula uses an operation without a typed chain expression.');
  };
  return convert(parsed.ast);
}

function typeExpr(kind: unknown, scale: unknown, target: unknown, path: string): unknown {
  const simple: Record<string, string> = {
    boolean: 'Bool', integer: 'Integer', text: 'Text', timestamp: 'Timestamp',
    identity: 'Identity', hash: 'Hash',
  };
  if (typeof kind === 'string' && simple[kind]) return simple[kind];
  if (kind === 'decimal') {
    if (typeof scale !== 'number' || !Number.isInteger(scale) || scale < 0 || scale > 30) {
      throw new BlueprintConversionError(`${path}.scale`, 'Decimal requires a scale from 0 to 30.');
    }
  return { Decimal: { scale } };
  }
  if (kind === 'reference') return { Reference: name(target, `${path}.target`) };
  if (kind === 'record') return { Record: name(target, `${path}.target`) };
  if (kind === 'enum') return { Enumeration: name(target, `${path}.target`) };
  if (kind === 'sum') return { Sum: name(target, `${path}.target`) };
  if (kind === 'list' || kind === 'optional') {
    const inner = typeExpr(target, scale, undefined, `${path}.target`);
  return { [kind === 'list' ? 'List' : 'Optional']: inner };
  }
  throw new BlueprintConversionError(`${path}.kind`, `Type kind ${String(kind)} needs a typed on-chain expression.`);
}

function studioType(value: unknown, index: number, collectionFields: Map<string, JsonObject[]>): unknown {
  const path = `$.types[${index}]`;
  const entry = object(value, path);
  onlyKeys(entry, path, ['name', 'kind', 'scale', 'target', 'variants', 'fields', 'summary', 'moduleId']);
  const id = name(entry.name, `${path}.name`);
  const summary = typeof entry.summary === 'string' && entry.summary.trim() ? entry.summary : id;
  for (const key of ['scale', 'target'] as const) {
    if (entry[key] !== undefined) throw new BlueprintConversionError(`${path}.${key}`, 'This declaration-level value belongs on a typed field.');
  }
  if (entry.kind === 'record') {
    if (entry.variants !== undefined) throw new BlueprintConversionError(`${path}.variants`, 'Record declarations use fields.');
    const matchingFields = collectionFields.get(id);
    const fields = array(entry.fields ?? [], `${path}.fields`).map((rawField, fieldIndex) => {
      const fieldPath = `${path}.fields[${fieldIndex}]`;
      const field = object(rawField, fieldPath);
      onlyKeys(field, fieldPath, ['name', 'kind', 'scale', 'target', 'summary']);
      const fieldName = name(field.name, `${fieldPath}.name`);
      const matchingField = matchingFields?.find((candidate) => candidate.name === fieldName);
      if (matchingFields && !matchingField) throw new BlueprintConversionError(fieldPath, 'The collection and record type fields differ.');
      if (matchingField && (matchingField.kind !== field.kind || matchingField.scale !== field.scale)) {
        throw new BlueprintConversionError(fieldPath, 'The collection and record type field declarations differ.');
      }
      const baseType = typeExpr(field.kind, field.scale, field.target, fieldPath);
  return {
        name: fieldName,
        ty: matchingField?.required === false || matchingField?.private === true ? { Optional: baseType } : baseType,
        summary: typeof field.summary === 'string' && field.summary.trim() ? field.summary : String(field.name),
      };
    });
    if (matchingFields && matchingFields.length !== fields.length) {
      throw new BlueprintConversionError(`${path}.fields`, 'The collection and record type fields differ.');
    }
  return { Record: { id, fields, summary } };
  }
  if (entry.kind === 'enum') {
    if (entry.fields !== undefined) throw new BlueprintConversionError(`${path}.fields`, 'Enumeration declarations use variants.');
    const variants = array(entry.variants ?? [], `${path}.variants`).map((rawVariant, variantIndex) => {
      const variantPath = `${path}.variants[${variantIndex}]`;
      const variant = object(rawVariant, variantPath);
      onlyKeys(variant, variantPath, ['name', 'fields']);
      if (Array.isArray(variant.fields) && variant.fields.length > 0) {
        throw new BlueprintConversionError(`${variantPath}.fields`, 'An enumeration alternative cannot carry fields; use a sum type.');
      }
      return name(variant.name, `${variantPath}.name`);
    });
  return { Enumeration: { id, variants, summary } };
  }
  if (entry.kind === 'sum') {
    if (entry.fields !== undefined) throw new BlueprintConversionError(`${path}.fields`, 'Sum declarations use variants.');
    const variants = array(entry.variants ?? [], `${path}.variants`).map((rawVariant, variantIndex) => {
      const variantPath = `${path}.variants[${variantIndex}]`;
      const variant = object(rawVariant, variantPath);
      onlyKeys(variant, variantPath, ['name', 'fields']);
      const fields = array(variant.fields ?? [], `${variantPath}.fields`);
      if (fields.length > 1) {
        throw new BlueprintConversionError(`${variantPath}.fields`, 'A sum alternative carries one typed value; group multiple fields in a declared record.');
      }
      const payload = fields.length === 1
        ? (() => {
            const field = object(fields[0], `${variantPath}.fields[0]`);
            onlyKeys(field, `${variantPath}.fields[0]`, ['name', 'kind', 'scale', 'target']);
            return typeExpr(field.kind, field.scale, field.target, `${variantPath}.fields[0]`);
          })()
        : null;
  return { name: name(variant.name, `${variantPath}.name`), payload };
    });
  return { Sum: { id, variants, summary } };
  }
  throw new BlueprintConversionError(`${path}.kind`, 'Only record, enum, and sum declarations belong in the Types section; use field types for other kinds.');
}

function retention(value: unknown, path: string): { period: unknown; on_expiry: string } {
  if (value === undefined || value === 'indefinite' || value === 'forever') {
  return { period: 'Indefinite', on_expiry: 'Review' };
  }
  if (typeof value === 'string') {
    const match = /^(\d+)\s*(ms|d|y|days?|years?)$/.exec(value.trim());
    if (match) {
      const multiplier = match[2] === 'ms' ? 1 : match[2] === 'd' || match[2].startsWith('day') ? 86_400_000 : 31_536_000_000;
      const millis = Number(match[1]) * multiplier;
      if (Number.isSafeInteger(millis) && millis > 0) return { period: { Milliseconds: millis }, on_expiry: 'Review' };
    }
  }
  throw new BlueprintConversionError(path, 'Use indefinite, forever, or a positive whole number of milliseconds, days, or years.');
}

function purposeTag(value: unknown, path: string): string {
  const statement = name(value, path);
  const tag = statement.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64);
  if (!/^[a-z][a-z0-9_]*$/.test(tag)) throw new BlueprintConversionError(path, 'The purpose cannot form a valid chain tag.');
  return tag;
}

function exactFiatAmount(value: unknown, scale: number, path: string): JsonObject {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new BlueprintConversionError(path, 'Expected a non-negative fiat amount.');
  }
  const text = value.toString();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match || (match[2] ?? '').length > scale) {
    throw new BlueprintConversionError(path, `The amount must have at most ${scale} decimal places.`);
  }
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(scale, '0') || '0');
  const units = whole * 10 ** scale + fraction;
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(units)) {
    throw new BlueprintConversionError(path, 'The fiat amount exceeds the exact JSON integer range.');
  }
  return { units, scale };
}

function economics(doc: JsonObject): JsonObject | null {
  if (doc.economics === undefined) return null;
  const source = object(doc.economics, '$.economics');
  onlyKeys(source, '$.economics', ['currency', 'revenue', 'payments']);
  if (Object.keys(source).length === 0) return null;
  const revenue = source.revenue === undefined ? null : object(source.revenue, '$.economics.revenue');
  const payments = source.payments === undefined ? null : object(source.payments, '$.economics.payments');
  if (revenue) onlyKeys(revenue, '$.economics.revenue', [
    'billingModel', 'currency', 'trialDays', 'meteredRateMinorUnits', 'meteredRateScale',
    'meteredRate', 'meteredUnit', 'meteredCap', 'tiers',
  ]);
  if (payments) onlyKeys(payments, '$.economics.payments', ['fiatProvider', 'checkoutChoice']);
  const currency = name(source.currency ?? revenue?.currency, '$.economics.currency');
  if (!/^[A-Z]{3}$/.test(currency)) throw new BlueprintConversionError('$.economics.currency', 'Use a three-letter fiat currency code.');
  if (source.currency !== undefined && revenue?.currency !== undefined && source.currency !== revenue.currency) {
    throw new BlueprintConversionError('$.economics.revenue.currency', 'The revenue and Economics currencies differ.');
  }
  const unit = { code: currency, name: currency, scale: 2 };
  if (!revenue && !payments) return { unit, sheets: [], amounts: [], limits: [] };
  if (!revenue || !payments) throw new BlueprintConversionError('$.economics', 'Both revenue and payment terms are required for commercial Economics.');
  const billingModel: Record<string, string> = {
    subscription: 'Subscription', metered: 'Metered', hybrid: 'Hybrid', 'one-time': 'OneTime',
  };
  const checkoutChoice: Record<string, string> = { hosted: 'Hosted', invoice: 'Invoice' };
  if (typeof revenue.billingModel !== 'string' || !billingModel[revenue.billingModel]) {
    throw new BlueprintConversionError('$.economics.revenue.billingModel', 'Choose subscription, metered, hybrid, or one-time.');
  }
  if (typeof payments.checkoutChoice !== 'string' || !checkoutChoice[payments.checkoutChoice]) {
    throw new BlueprintConversionError('$.economics.payments.checkoutChoice', 'Choose hosted or invoice.');
  }
  const trialDays = revenue.trialDays;
  const meteredCap = revenue.meteredCap;
  if (typeof trialDays !== 'number' || !Number.isSafeInteger(trialDays) || trialDays < 0 || trialDays > 4294967295) {
    throw new BlueprintConversionError('$.economics.revenue.trialDays', 'Expected a non-negative whole number of days.');
  }
  if (typeof meteredCap !== 'number' || !Number.isSafeInteger(meteredCap) || meteredCap < 0) {
    throw new BlueprintConversionError('$.economics.revenue.meteredCap', 'Expected a non-negative whole number.');
  }
  let meteredRate: JsonObject;
  if (revenue.meteredRateMinorUnits !== undefined) {
    if (revenue.meteredRateScale !== 2 || typeof revenue.meteredRateMinorUnits !== 'number'
      || !Number.isSafeInteger(revenue.meteredRateMinorUnits) || revenue.meteredRateMinorUnits < 0) {
      throw new BlueprintConversionError('$.economics.revenue.meteredRateMinorUnits', 'Expected exact non-negative minor units at scale 2.');
    }
    meteredRate = { units: revenue.meteredRateMinorUnits, scale: 2 };
    if (revenue.meteredRate !== undefined && JSON.stringify(meteredRate) !== JSON.stringify(exactFiatAmount(revenue.meteredRate, 2, '$.economics.revenue.meteredRate'))) {
      throw new BlueprintConversionError('$.economics.revenue.meteredRate', 'The floating display rate differs from its exact minor units.');
    }
  } else {
    meteredRate = exactFiatAmount(revenue.meteredRate ?? 0, 2, '$.economics.revenue.meteredRate');
  }
  const tiers = array(revenue.tiers ?? [], '$.economics.revenue.tiers').map((raw, index) => {
    const path = `$.economics.revenue.tiers[${index}]`;
    const tier = object(raw, path);
    onlyKeys(tier, path, ['name', 'monthly', 'annual', 'monthlyMinorUnits', 'annualMinorUnits', 'scale', 'limit']);
    const exactTierPrice = (field: 'monthly' | 'annual'): JsonObject => {
      const minor = tier[`${field}MinorUnits`];
      if (minor === undefined) return exactFiatAmount(tier[field], 2, `${path}.${field}`);
      if (tier.scale !== 2 || typeof minor !== 'number' || !Number.isSafeInteger(minor) || minor < 0) {
        throw new BlueprintConversionError(`${path}.${field}MinorUnits`, 'Expected exact non-negative minor units at scale 2.');
      }
      const amount = { units: minor, scale: 2 };
      if (tier[field] !== undefined && JSON.stringify(amount) !== JSON.stringify(exactFiatAmount(tier[field], 2, `${path}.${field}`))) {
        throw new BlueprintConversionError(`${path}.${field}`, 'The display price differs from its exact minor units.');
      }
      return amount;
    };
  return {
      name: name(tier.name, `${path}.name`),
      monthly: exactTierPrice('monthly'),
      annual: exactTierPrice('annual'),
      limit: typeof tier.limit === 'string' ? tier.limit : '',
    };
  });
  return {
    unit, sheets: [], amounts: [], limits: [],
    commercial: {
      revenue: {
        billing_model: billingModel[revenue.billingModel as string],
        trial_days: trialDays,
        metered_rate: meteredRate,
        metered_unit: name(revenue.meteredUnit, '$.economics.revenue.meteredUnit'),
        metered_cap: meteredCap,
        tiers,
      },
      payments: {
        fiat_provider: name(payments.fiatProvider, '$.economics.payments.fiatProvider'),
        checkout_choice: checkoutChoice[payments.checkoutChoice as string],
      },
    },
  };
}

function governance(doc: JsonObject): JsonObject {
  const source = object(doc.governance ?? {}, '$.governance');
  onlyKeys(source, '$.governance', ['authority', 'quorum', 'process']);
  const authority = object(source.authority ?? {}, '$.governance.authority');
  onlyKeys(authority, '$.governance.authority', ['roles', 'threshold_percent', 'minimum_voters', 'multi_org']);
  const roles = array(authority.roles ?? [], '$.governance.authority.roles')
    .map((role, index) => name(role, `$.governance.authority.roles[${index}]`));
  const multiOrg = authority.multi_org === undefined || authority.multi_org === null
    ? null : object(authority.multi_org, '$.governance.authority.multi_org');
  if (multiOrg) {
    onlyKeys(multiOrg, '$.governance.authority.multi_org', ['organisations', 'required_organisations']);
    array(multiOrg.organisations, '$.governance.authority.multi_org.organisations').forEach((raw, index) => {
      const path = `$.governance.authority.multi_org.organisations[${index}]`;
      const org = object(raw, path);
      onlyKeys(org, path, ['id', 'roles', 'minimum_approvals']);
      name(org.id, `${path}.id`);
      array(org.roles, `${path}.roles`).forEach((role, position) => name(role, `${path}.roles[${position}]`));
      unsigned(org.minimum_approvals, `${path}.minimum_approvals`, 4294967295);
    });
    unsigned(multiOrg.required_organisations, '$.governance.authority.multi_org.required_organisations', 4294967295);
  }
  const quorum = array(source.quorum ?? [], '$.governance.quorum');
  quorum.forEach((raw, index) => {
    const path = `$.governance.quorum[${index}]`;
    const rule = object(raw, path);
    onlyKeys(rule, path, ['class', 'threshold_percent', 'minimum_voters', 'delay_millis']);
    if (!['Routine', 'Financial', 'Structural', 'Constitutional'].includes(String(rule.class))) {
      throw new BlueprintConversionError(`${path}.class`, 'Choose one of the four transaction classes.');
    }
    unsigned(rule.threshold_percent, `${path}.threshold_percent`, 100);
    unsigned(rule.minimum_voters, `${path}.minimum_voters`, 4294967295);
    unsigned(rule.delay_millis, `${path}.delay_millis`);
  });
  const process = object(source.process ?? {}, '$.governance.process');
  onlyKeys(process, '$.governance.process', ['stages']);
  const stages = array(process.stages ?? [], '$.governance.process.stages');
  stages.forEach((raw, index) => {
    const path = `$.governance.process.stages[${index}]`;
    const stage = object(raw, path);
    onlyKeys(stage, path, ['id', 'roles', 'duration_millis', 'summary']);
    name(stage.id, `${path}.id`);
    array(stage.roles, `${path}.roles`).forEach((role, position) => name(role, `${path}.roles[${position}]`));
    unsigned(stage.duration_millis, `${path}.duration_millis`);
    name(stage.summary, `${path}.summary`);
  });
  return {
    authority: {
      roles,
      threshold_percent: unsigned(authority.threshold_percent ?? 0, '$.governance.authority.threshold_percent', 100),
      minimum_voters: unsigned(authority.minimum_voters ?? 0, '$.governance.authority.minimum_voters', 4294967295),
      multi_org: multiOrg,
    },
    quorum,
    process: { stages },
  };
}

function studioCollection(value: unknown, index: number): unknown {
  const path = `$.collections[${index}]`;
  const entry = object(value, path);
  onlyKeys(entry, path, [
    'name', 'recordType', 'primaryKey', 'secondaryIndexes', 'fields', 'privacyClass',
    'personalData', 'lawfulBasis', 'purpose', 'retention', 'consentTracking', 'erasureRule', 'summary', 'moduleId',
    'keyHolders', 'commitmentField', 'locatorField',
  ]);
  const id = name(entry.name, `${path}.name`);
  const recordType = name(entry.recordType, `${path}.recordType`);
  const primaryKey = name(entry.primaryKey, `${path}.primaryKey`);
  const declaredFields = array(entry.fields ?? [], `${path}.fields`);
  for (const [fieldIndex, rawField] of declaredFields.entries()) {
    const fieldPath = `${path}.fields[${fieldIndex}]`;
    const field = object(rawField, fieldPath);
    onlyKeys(field, fieldPath, ['name', 'kind', 'scale', 'target', 'required', 'private', 'unique']);
    for (const flag of ['required', 'private', 'unique'] as const) {
      if (field[flag] !== undefined && typeof field[flag] !== 'boolean') {
        throw new BlueprintConversionError(`${fieldPath}.${flag}`, 'Expected a boolean field setting.');
      }
    }
  }
  if (entry.personalData !== undefined && typeof entry.personalData !== 'boolean') {
    throw new BlueprintConversionError(`${path}.personalData`, 'Expected a boolean personal-data declaration.');
  }
  const personalData = entry.personalData === true;
  let lawfulBasis: unknown = null;
  if (entry.lawfulBasis === 'consent') lawfulBasis = 'Consent';
  else if (entry.lawfulBasis !== undefined && entry.lawfulBasis !== null) {
    const declared = object(entry.lawfulBasis, `${path}.lawfulBasis`);
    onlyKeys(declared, `${path}.lawfulBasis`, ['legitimateUse']);
    const category = name(declared.legitimateUse, `${path}.lawfulBasis.legitimateUse`);
    if (!['VoluntaryProvision', 'StateSubsidyOrService', 'LegalFunction', 'LegalObligation', 'JudicialOrder', 'MedicalEmergency', 'PublicHealthEmergency', 'DisasterOrSafety', 'Employment'].includes(category)) {
      throw new BlueprintConversionError(`${path}.lawfulBasis.legitimateUse`, 'Choose a declared legitimate-use category.');
    }
    lawfulBasis = { LegitimateUse: category };
  }
  const consentTracking = entry.consentTracking === undefined || entry.consentTracking === false ? null
    : name(entry.consentTracking, `${path}.consentTracking`);
  const erasureRule = entry.erasureRule === undefined || entry.erasureRule === null ? null
    : name(entry.erasureRule, `${path}.erasureRule`);
  if (personalData && (!lawfulBasis || !erasureRule || (lawfulBasis === 'Consent' && !consentTracking))) {
    throw new BlueprintConversionError(path, 'Personal data requires a lawful basis, erasure rule, and a consent rule when consent is the basis.');
  }
  if (!personalData && (lawfulBasis || consentTracking || erasureRule)) {
    throw new BlueprintConversionError(path, 'Declare personalData before adding lawful-basis or personal-data rules.');
  }
  const privacyClass = entry.privacyClass ?? 'open';
  const keyHolders = array(entry.keyHolders ?? [], `${path}.keyHolders`)
    .map((role, roleIndex) => name(role, `${path}.keyHolders[${roleIndex}]`));
  let privacy: unknown;
  if (privacyClass === 'open' || privacyClass === 'hash_only') {
    const hasPrivateFields = declaredFields.some((field) => (field as JsonObject).private === true);
    if ((keyHolders.length && !hasPrivateFields) || (hasPrivateFields && !keyHolders.length)
      || entry.commitmentField !== undefined || entry.locatorField !== undefined) {
      throw new BlueprintConversionError(path, 'This privacy class cannot carry encryption keys or external locator fields.');
    }
    privacy = privacyClass === 'open' ? 'Open' : 'HashOnly';
  } else if (privacyClass === 'encrypted' || privacyClass === 'encrypted_payload') {
    if (!keyHolders.length || entry.commitmentField !== undefined || entry.locatorField !== undefined) {
      throw new BlueprintConversionError(path, 'Encrypted payloads require key-holder roles and no external locator fields.');
    }
    privacy = { Encrypted: { key_holders: keyHolders } };
  } else if (privacyClass === 'external' || privacyClass === 'external_payload') {
    if (keyHolders.length) throw new BlueprintConversionError(`${path}.keyHolders`, 'An external payload uses a commitment and locator, not collection key holders.');
    privacy = { External: {
      commitment: name(entry.commitmentField, `${path}.commitmentField`).split('.'),
      locator: name(entry.locatorField, `${path}.locatorField`).split('.'),
    } };
  } else {
    throw new BlueprintConversionError(`${path}.privacyClass`, 'Choose open, hash_only, encrypted, or external.');
  }
  const statement = name(entry.purpose, `${path}.purpose`);
  const tag = purposeTag(statement, `${path}.purpose`);
  const indexes = array(entry.secondaryIndexes ?? [], `${path}.secondaryIndexes`).map((rawIndex, index) => {
    const field = name(rawIndex, `${path}.secondaryIndexes[${index}]`);
  return { name: field.replace(/\./g, '_'), fields: [field.split('.')], unique: false };
  });
  if (declaredFields.length > 0 && !declaredFields.some((field) => (field as JsonObject).name === primaryKey)) {
    throw new BlueprintConversionError(`${path}.primaryKey`, 'The primary key must name a declared collection field.');
  }
  for (const [fieldIndex, rawField] of declaredFields.entries()) {
    const field = rawField as JsonObject;
    if (field.unique === true && field.name !== primaryKey) {
      const existingIndex = indexes.find((index) => index.fields.length === 1 && index.fields[0].length === 1 && index.fields[0][0] === field.name);
      if (existingIndex) existingIndex.unique = true;
      else indexes.push({ name: `${String(field.name)}_unique`, fields: [[String(field.name)]], unique: true });
    }
  }
  if ((privacyClass === 'encrypted' || privacyClass === 'encrypted_payload') && indexes.length > 0) {
    throw new BlueprintConversionError(`${path}.secondaryIndexes`, 'An encrypted payload cannot expose secondary or unique index values.');
  }
  if ((privacyClass === 'encrypted' || privacyClass === 'encrypted_payload')
    && !declaredFields.some((field) => (field as JsonObject).name !== primaryKey)) {
    throw new BlueprintConversionError(`${path}.fields`, 'An encrypted payload needs a value field apart from its public primary key.');
  }
  return {
    id, record_type: recordType, primary_key: primaryKey.split('.'), indexes,
    privacy, retention: retention(entry.retention, `${path}.retention`),
    purpose: { statement, purposes: [tag] },
    summary: typeof entry.summary === 'string' && entry.summary.trim() ? entry.summary : id,
    personal_data: personalData, lawful_basis: lawfulBasis, consent_tracking: consentTracking, erasure_rule: erasureRule,
  };
}

function encryptedFields(collections: unknown[]): JsonObject[] {
  return collections.flatMap((raw, index) => {
    const path = `$.collections[${index}]`;
    const entry = object(raw, path);
    const collection = name(entry.name, `${path}.name`);
    const holders = array(entry.keyHolders ?? [], `${path}.keyHolders`)
      .map((role, roleIndex) => name(role, `${path}.keyHolders[${roleIndex}]`));
    const primary = name(entry.primaryKey, `${path}.primaryKey`);
    const wholePayload = entry.privacyClass === 'encrypted' || entry.privacyClass === 'encrypted_payload';
    const indexed = new Set(array(entry.secondaryIndexes ?? [], `${path}.secondaryIndexes`)
      .map((field, fieldIndex) => name(field, `${path}.secondaryIndexes[${fieldIndex}]`)));
    return array(entry.fields ?? [], `${path}.fields`).flatMap((rawField, fieldIndex) => {
      const fieldPath = `${path}.fields[${fieldIndex}]`;
      const field = object(rawField, fieldPath);
      const fieldName = name(field.name, `${fieldPath}.name`);
      if (field.private !== true && (!wholePayload || fieldName === primary)) return [];
      if ((entry.privacyClass ?? 'open') !== 'open') {
        if (!wholePayload) throw new BlueprintConversionError(fieldPath, 'Field encryption requires an open or encrypted collection.');
      }
      if (!holders.length) throw new BlueprintConversionError(`${path}.keyHolders`, 'Private fields require at least one key-holder role.');
      if (fieldName === primary || indexed.has(fieldName) || field.unique === true) {
        throw new BlueprintConversionError(fieldPath, 'A private field cannot be a primary, unique, or secondary index key.');
      }
      if (field.required === false) {
        throw new BlueprintConversionError(`${fieldPath}.required`, 'Encrypted fields must be required so every new record carries sealed ciphertext.');
      }
      return [{ collection, field: fieldName, key_holders: holders }];
    });
  });
}

function typedValue(value: unknown, path: string): unknown {
  if (typeof value === 'boolean') return { Bool: value };
  if (typeof value === 'string') return { Text: value };
  if (typeof value === 'number' && Number.isSafeInteger(value)) return { Integer: value };
  throw new BlueprintConversionError(path, 'Module parameters must be exact text, boolean, or integer values until a typed composite value is declared.');
}

function composition(doc: JsonObject, contributions: JsonObject[]): JsonObject {
  const outcomes = array(doc.outcomes ?? [], '$.outcomes').map((raw, index) => {
    const path = `$.outcomes[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['id', 'title', 'moduleIds']);
  return {
      id: name(item.id, `${path}.id`),
      title: item.title === undefined ? null : name(item.title, `${path}.title`),
      moduleIds: array(item.moduleIds ?? [], `${path}.moduleIds`).map((id, position) => name(id, `${path}.moduleIds[${position}]`)),
    };
  });
  const modules = array(doc.modules ?? [], '$.modules').map((raw, index) => {
    const path = `$.modules[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['id', 'name', 'params']);
    const params = object(item.params ?? {}, `${path}.params`);
  return {
      id: name(item.id, `${path}.id`),
      name: item.name === undefined ? null : name(item.name, `${path}.name`),
      params: Object.fromEntries(Object.entries(params).map(([key, value]) => [key, typedValue(value, `${path}.params.${key}`)])),
    };
  });
  const links = array(doc.links ?? [], '$.links').map((raw, index) => {
    const path = `$.links[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['source', 'target', 'kind']);
    if (!['requires', 'feeds', 'triggers', 'governs'].includes(String(item.kind))) {
      throw new BlueprintConversionError(`${path}.kind`, 'Use requires, feeds, triggers, or governs.');
    }
  return { source: name(item.source, `${path}.source`), target: name(item.target, `${path}.target`), kind: item.kind };
  });
  return { outcomes, modules, links, ...(contributions.length ? { contributions } : {}) };
}

function sourceContributions(doc: JsonObject): JsonObject[] {
  const result: JsonObject[] = [];
  for (const section of ['types', 'collections', 'rules', 'actions', 'workflows'] as const) {
    for (const [index, raw] of array(doc[section] ?? [], `$.${section}`).entries()) {
      const item = object(raw, `$.${section}[${index}]`);
      if (item.moduleId === undefined) continue;
      result.push({
        module_id: name(item.moduleId, `$.${section}[${index}].moduleId`),
        section,
        element_id: name(item.name, `$.${section}[${index}].name`),
      });
    }
  }
  for (const [index, raw] of array(doc.composedBlocks ?? [], '$.composedBlocks').entries()) {
    const item = object(raw, `$.composedBlocks[${index}]`);
    if (item.moduleId !== undefined) result.push({
      module_id: name(item.moduleId, `$.composedBlocks[${index}].moduleId`),
      section: 'blocks',
      element_id: name(item.id, `$.composedBlocks[${index}].id`),
    });
  }
  return result;
}

function effects(value: unknown, path: string): JsonObject[] {
  const allowed = ['Insert', 'Update', 'Delete', 'Read', 'Emit', 'Transition', 'RunBlock'];
  return array(value ?? [], path).map((raw, index) => {
    const effectPath = `${path}[${index}]`;
    const effect = object(raw, effectPath);
    const variants = Object.keys(effect);
    if (variants.length !== 1 || !allowed.includes(variants[0])) {
      throw new BlueprintConversionError(effectPath, 'Use one typed effect variant from the chain Blueprint schema.');
    }
    return effect;
  });
}

function blocks(doc: JsonObject): JsonObject[] {
  return array(doc.composedBlocks ?? [], '$.composedBlocks').map((raw, index) => {
    const path = `$.composedBlocks[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['id', 'summary', 'inputs', 'outputs', 'effects', 'uses', 'moduleId']);
    if (item.uses !== undefined) {
      throw new BlueprintConversionError(`${path}.uses`, 'Declare each nested block call as a typed RunBlock effect with input arguments.');
    }
    const id = name(item.id, `${path}.id`);
    const inputs = array(item.inputs ?? [], `${path}.inputs`).map((rawInput, position) => {
      const inputPath = `${path}.inputs[${position}]`;
      const input = object(rawInput, inputPath);
      onlyKeys(input, inputPath, ['name', 'kind', 'scale', 'target', 'summary']);
      const inputName = name(input.name, `${inputPath}.name`);
  return {
        name: inputName, ty: typeExpr(input.kind, input.scale, input.target, inputPath),
        summary: input.summary === undefined ? inputName : name(input.summary, `${inputPath}.summary`),
      };
    });
    const outputs = array(item.outputs ?? [], `${path}.outputs`).map((rawOutput, position) => {
      const outputPath = `${path}.outputs[${position}]`;
      const output = object(rawOutput, outputPath);
      onlyKeys(output, outputPath, ['name', 'kind', 'scale', 'target', 'value']);
      const outputName = name(output.name, `${outputPath}.name`);
      const value = object(output.value, `${outputPath}.value`);
      if (Object.keys(value).length !== 1) {
        throw new BlueprintConversionError(`${outputPath}.value`, 'The output needs one typed expression that produces its value.');
      }
  return { name: outputName, ty: typeExpr(output.kind, output.scale, output.target, outputPath), value };
    });
  return {
      id, inputs, outputs, effects: effects(item.effects, `${path}.effects`),
      summary: item.summary === undefined ? id : name(item.summary, `${path}.summary`),
    };
  });
}

function actions(doc: JsonObject): JsonObject[] {
  const classes: Record<string, string> = {
    routine: 'Routine', financial: 'Financial', structural: 'Structural', constitutional: 'Constitutional',
  };
  return array(doc.actions ?? [], '$.actions').map((raw, index) => {
    const path = `$.actions[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, [
      'name', 'summary', 'parameters', 'preconditions', 'effects', 'compensation',
      'emittedEvents', 'reads', 'writes', 'transactionClass', 'permittedRoles', 'moduleId',
    ]);
    for (const section of ['reads', 'writes'] as const) {
      if (array(item[section] ?? [], `${path}.${section}`).length > 0) {
        throw new BlueprintConversionError(`${path}.${section}`, 'Access manifests are derived from typed effects; remove this duplicate declaration.');
      }
    }
    const id = name(item.name, `${path}.name`);
    const txClass = item.transactionClass ?? 'routine';
    if (typeof txClass !== 'string' || !classes[txClass]) {
      throw new BlueprintConversionError(`${path}.transactionClass`, 'Choose routine, financial, structural, or constitutional.');
    }
    const params = array(item.parameters ?? [], `${path}.parameters`).map((rawParam, paramIndex) => {
      const paramPath = `${path}.parameters[${paramIndex}]`;
      const param = object(rawParam, paramPath);
      onlyKeys(param, paramPath, ['name', 'kind', 'scale', 'target', 'summary']);
      const paramName = name(param.name, `${paramPath}.name`);
  return {
        name: paramName, ty: typeExpr(param.kind, param.scale, param.target, paramPath),
        summary: typeof param.summary === 'string' && param.summary.trim() ? param.summary : paramName,
      };
    });
  return {
      id, params,
      preconditions: array(item.preconditions ?? [], `${path}.preconditions`).map((entry, position) => name(entry, `${path}.preconditions[${position}]`)),
      effects: effects(item.effects, `${path}.effects`),
      compensation: effects(item.compensation, `${path}.compensation`),
      emits: array(item.emittedEvents ?? [], `${path}.emittedEvents`).map((entry, position) => name(entry, `${path}.emittedEvents[${position}]`)),
      class: classes[txClass],
      roles: array(item.permittedRoles ?? [], `${path}.permittedRoles`).map((entry, position) => name(entry, `${path}.permittedRoles[${position}]`)),
      summary: typeof item.summary === 'string' && item.summary.trim() ? item.summary : id,
    };
  });
}

function rules(doc: JsonObject): JsonObject {
  const invariants: JsonObject[] = [];
  const preconditions: JsonObject[] = [];
  for (const [index, raw] of array(doc.rules ?? [], '$.rules').entries()) {
    const path = `$.rules[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['name', 'plainSentence', 'fix', 'kind', 'collection', 'inputs', 'formal', 'moduleId']);
    const id = name(item.name, `${path}.name`);
    const problem = name(item.plainSentence, `${path}.plainSentence`);
    const fix = name(item.fix, `${path}.fix`);
    const holds = object(item.formal, `${path}.formal`);
    if (Object.keys(holds).length !== 1) {
      throw new BlueprintConversionError(`${path}.formal`, 'A formal rule must be one typed chain expression.');
    }
    if (item.kind === 'invariant') {
      if (item.inputs !== undefined) throw new BlueprintConversionError(`${path}.inputs`, 'An invariant binds its collection record.');
      invariants.push({ id, collection: name(item.collection, `${path}.collection`), holds, problem, fix });
    } else if (item.kind === 'precondition') {
      if (item.collection !== undefined) throw new BlueprintConversionError(`${path}.collection`, 'A precondition binds named inputs.');
      const inputs = array(item.inputs ?? [], `${path}.inputs`).map((rawInput, inputIndex) => {
        const inputPath = `${path}.inputs[${inputIndex}]`;
        const input = object(rawInput, inputPath);
        onlyKeys(input, inputPath, ['name', 'kind', 'scale', 'target']);
  return { name: name(input.name, `${inputPath}.name`), ty: typeExpr(input.kind, input.scale, input.target, inputPath) };
      });
      preconditions.push({ id, inputs, holds, problem, fix });
    } else {
      throw new BlueprintConversionError(`${path}.kind`, 'Choose invariant or precondition.');
    }
  }
  return { invariants, preconditions };
}

function workflows(doc: JsonObject): JsonObject[] {
  return array(doc.workflows ?? [], '$.workflows').map((raw, index) => {
    const path = `$.workflows[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['name', 'collection', 'stateField', 'initialState', 'terminalStates', 'states', 'transitions', 'deadlines', 'cycles', 'summary', 'moduleId']);
    const id = name(item.name, `${path}.name`);
    const stateNames = array(item.states, `${path}.states`).map((state, position) => name(state, `${path}.states[${position}]`));
    const terminal = new Set(array(item.terminalStates ?? [], `${path}.terminalStates`).map((state, position) => name(state, `${path}.terminalStates[${position}]`)));
    for (const state of terminal) {
      if (!stateNames.includes(state)) throw new BlueprintConversionError(`${path}.terminalStates`, `Terminal state ${state} is undeclared.`);
    }
    const states = stateNames.map((state) => ({ id: state, final_state: terminal.has(state), title: state, summary: state }));
    const timers: JsonObject[] = [];
    const transitions: JsonObject[] = [];
    for (const [position, rawTransition] of array(item.transitions, `${path}.transitions`).entries()) {
      const transitionPath = `${path}.transitions[${position}]`;
      const entry = object(rawTransition, transitionPath);
      onlyKeys(entry, transitionPath, ['from', 'to', 'guard', 'timerMs', 'deadlineMs', 'action', 'roles']);
      if (entry.deadlineMs !== undefined) {
        throw new BlueprintConversionError(`${transitionPath}.deadlineMs`, 'A deadline needs an absolute typed due-time expression and an on-miss action.');
      }
      const from = name(entry.from, `${transitionPath}.from`);
      const to = name(entry.to, `${transitionPath}.to`);
      if (entry.timerMs !== undefined) {
        if (entry.guard !== undefined || entry.action !== undefined) {
          throw new BlueprintConversionError(`${transitionPath}.timerMs`, 'A timer cannot preserve a guarded or action-bound transition.');
        }
        timers.push({ id: `${id}_timer_${position}`, state: from, after_millis: unsigned(entry.timerMs, `${transitionPath}.timerMs`), on_expiry: { MoveTo: to } });
        continue;
      }
      const guard = entry.guard === undefined ? null : object(entry.guard, `${transitionPath}.guard`);
      if (guard && Object.keys(guard).length !== 1) throw new BlueprintConversionError(`${transitionPath}.guard`, 'The guard must be one typed expression.');
      transitions.push({
        id: `${id}_transition_${position}`, from, to, guard,
        action: entry.action === undefined ? null : name(entry.action, `${transitionPath}.action`),
        roles: array(entry.roles ?? [], `${transitionPath}.roles`).map((role, roleIndex) => name(role, `${transitionPath}.roles[${roleIndex}]`)),
      });
    }
    const cycles = item.cycles === undefined || item.cycles === 'forbid' ? 'Forbid'
      : item.cycles === 'allow' ? 'Allow' : null;
    if (!cycles) throw new BlueprintConversionError(`${path}.cycles`, 'Choose allow or forbid.');
    const deadlines = array(item.deadlines ?? [], `${path}.deadlines`).map((rawDeadline, position) => {
      const deadlinePath = `${path}.deadlines[${position}]`;
      const deadline = object(rawDeadline, deadlinePath);
      onlyKeys(deadline, deadlinePath, ['id', 'state', 'due', 'onMiss']);
      const due = object(deadline.due, `${deadlinePath}.due`);
      if (Object.keys(due).length !== 1) throw new BlueprintConversionError(`${deadlinePath}.due`, 'A deadline needs exactly one typed time expression.');
      const onMiss = object(deadline.onMiss, `${deadlinePath}.onMiss`);
      if (Object.keys(onMiss).length !== 1 || !['MoveTo', 'Run', 'Emit'].includes(Object.keys(onMiss)[0])) {
        throw new BlueprintConversionError(`${deadlinePath}.onMiss`, 'Choose one typed MoveTo, Run, or Emit step.');
      }
  return { id: name(deadline.id, `${deadlinePath}.id`), state: name(deadline.state, `${deadlinePath}.state`), due, on_miss: onMiss };
    });
  return {
      id, collection: name(item.collection, `${path}.collection`),
      state_field: name(item.stateField, `${path}.stateField`).split('.'),
      states, initial: name(item.initialState ?? stateNames[0], `${path}.initialState`),
      transitions, timers, deadlines, cycles,
      summary: typeof item.summary === 'string' && item.summary.trim() ? item.summary : id,
    };
  });
}

function integrations(doc: JsonObject): JsonObject {
  const providers: JsonObject[] = [];
  const feeds: JsonObject[] = [];
  const bridges: JsonObject[] = [];
  const triggers: JsonObject[] = [];
  const signerPolicy = (raw: unknown, path: string): JsonObject => {
    const policy = object(raw, path);
    onlyKeys(policy, path, ['signers', 'roles', 'credentials']);
  return {
      signers: unsigned(policy.signers, `${path}.signers`, 65535),
      roles: array(policy.roles, `${path}.roles`).map((role, index) => name(role, `${path}.roles[${index}]`)),
      credentials: array(policy.credentials ?? [], `${path}.credentials`).map((credential, index) => name(credential, `${path}.credentials[${index}]`)),
    };
  };
  for (const [index, raw] of array(doc.integrations ?? [], '$.integrations').entries()) {
    const path = `$.integrations[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, [
      'providerId', 'category', 'oracleFeed', 'bridgeEndpoint', 'trigger',
      'attestationRequired', 'attestation', 'feed', 'bridge', 'externalTrigger',
      'environment', 'enabled', 'credentialRef',
    ]);
    const id = name(item.providerId, `${path}.providerId`);
    if (item.attestationRequired !== undefined && typeof item.attestationRequired !== 'boolean') {
      throw new BlueprintConversionError(`${path}.attestationRequired`, 'Expected a boolean.');
    }
    const required = item.attestationRequired === true;
    if (item.enabled !== undefined && typeof item.enabled !== 'boolean') {
      throw new BlueprintConversionError(`${path}.enabled`, 'Expected a boolean.');
    }
    const environment = item.environment === undefined || item.environment === 'test' ? 'Test'
      : item.environment === 'live' ? 'Live' : null;
    if (!environment) throw new BlueprintConversionError(`${path}.environment`, 'Choose test or live.');
    const attestation = item.attestation === undefined ? null : signerPolicy(item.attestation, `${path}.attestation`);
    if (required && !attestation) throw new BlueprintConversionError(`${path}.attestation`, 'Attestation needs a signer count and roles.');
    const optionalText = (key: string): string | null => item[key] === undefined ? null : name(item[key], `${path}.${key}`);
    providers.push({
      id,
      category: optionalText('category'),
      environment,
      enabled: item.enabled !== false,
      credential_ref: optionalText('credentialRef'),
      oracle_feed: optionalText('oracleFeed'),
      bridge_endpoint: optionalText('bridgeEndpoint'),
      trigger: optionalText('trigger'),
      attestation_required: required,
      attestation,
    });
    if (item.feed !== undefined) {
      const feedPath = `${path}.feed`;
      const feed = object(item.feed, feedPath);
      onlyKeys(feed, feedPath, ['id', 'target', 'recordType', 'refreshMillis', 'attestation', 'summary']);
      feeds.push({
        id: name(feed.id, `${feedPath}.id`), target: name(feed.target, `${feedPath}.target`),
        record_type: name(feed.recordType, `${feedPath}.recordType`),
        refresh_millis: unsigned(feed.refreshMillis, `${feedPath}.refreshMillis`),
        attestation: signerPolicy(feed.attestation, `${feedPath}.attestation`),
        summary: name(feed.summary, `${feedPath}.summary`),
      });
    }
    if (item.bridge !== undefined) {
      const bridgePath = `${path}.bridge`;
      const bridge = object(item.bridge, bridgePath);
      onlyKeys(bridge, bridgePath, ['id', 'network', 'direction', 'collection', 'attestation', 'summary']);
      const direction = { inbound: 'Inbound', outbound: 'Outbound', both: 'BothWays' }[String(bridge.direction) as 'inbound' | 'outbound' | 'both'];
      if (!direction) throw new BlueprintConversionError(`${bridgePath}.direction`, 'Choose inbound, outbound, or both.');
      bridges.push({
        id: name(bridge.id, `${bridgePath}.id`), network: name(bridge.network, `${bridgePath}.network`),
        direction, collection: name(bridge.collection, `${bridgePath}.collection`),
        attestation: signerPolicy(bridge.attestation, `${bridgePath}.attestation`),
        summary: name(bridge.summary, `${bridgePath}.summary`),
      });
    }
    if (item.externalTrigger !== undefined) {
      const triggerPath = `${path}.externalTrigger`;
      const trigger = object(item.externalTrigger, triggerPath);
      onlyKeys(trigger, triggerPath, ['id', 'action', 'attestation', 'summary']);
      triggers.push({
        id: name(trigger.id, `${triggerPath}.id`), action: name(trigger.action, `${triggerPath}.action`),
        attestation: signerPolicy(trigger.attestation, `${triggerPath}.attestation`),
        summary: name(trigger.summary, `${triggerPath}.summary`),
      });
    }
  }
  return { feeds, bridges, triggers, ...(providers.length ? { providers } : {}) };
}

function identities(doc: JsonObject): JsonObject {
  const units = new Map<string, JsonObject>();
  const credentials: JsonObject[] = [];
  const delegations: JsonObject[] = [];
  const roles = array(doc.identities ?? [], '$.identities').map((raw, index) => {
    const path = `$.identities[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['name', 'unit', 'credentials', 'credentialDefinitions', 'delegations']);
    const id = name(item.name, `${path}.name`);
    const requiredCredentials = array(item.credentials ?? [], `${path}.credentials`)
      .map((credential, position) => name(credential, `${path}.credentials[${position}]`));
    for (const [position, rawCredential] of array(item.credentialDefinitions ?? [], `${path}.credentialDefinitions`).entries()) {
      const credentialPath = `${path}.credentialDefinitions[${position}]`;
      const credential = object(rawCredential, credentialPath);
      onlyKeys(credential, credentialPath, ['id', 'issuerUnit', 'issuerRole', 'externalAuthority', 'validityMillis', 'untilRevoked', 'attests']);
      const issuers = ['issuerUnit', 'issuerRole', 'externalAuthority'].filter((field) => credential[field] !== undefined);
      if (issuers.length !== 1) throw new BlueprintConversionError(credentialPath, 'Choose exactly one credential issuer: unit, role, or external authority.');
      const issuer = issuers[0] === 'issuerUnit' ? { Unit: name(credential.issuerUnit, `${credentialPath}.issuerUnit`) }
        : issuers[0] === 'issuerRole' ? { Role: name(credential.issuerRole, `${credentialPath}.issuerRole`) }
        : { External: { authority: name(credential.externalAuthority, `${credentialPath}.externalAuthority`) } };
      if ((credential.validityMillis !== undefined) === (credential.untilRevoked !== undefined)) {
        throw new BlueprintConversionError(credentialPath, 'Choose a validity duration or untilRevoked, exactly once.');
      }
      if (credential.untilRevoked !== undefined && credential.untilRevoked !== true) {
        throw new BlueprintConversionError(`${credentialPath}.untilRevoked`, 'Use true for a credential valid until revocation.');
      }
      const validityMillis = credential.validityMillis === undefined ? null : unsigned(credential.validityMillis, `${credentialPath}.validityMillis`);
      if (validityMillis === 0) throw new BlueprintConversionError(`${credentialPath}.validityMillis`, 'The validity duration must be positive.');
      credentials.push({
        id: name(credential.id, `${credentialPath}.id`), issuer,
        validity: credential.untilRevoked === true ? 'UntilRevoked' : { Milliseconds: validityMillis },
        attests: name(credential.attests, `${credentialPath}.attests`),
      });
    }
    for (const [position, rawDelegation] of array(item.delegations ?? [], `${path}.delegations`).entries()) {
      const delegationPath = `${path}.delegations[${position}]`;
      const delegation = object(rawDelegation, delegationPath);
      onlyKeys(delegation, delegationPath, ['id', 'to', 'scope', 'maximumMillis', 'requires']);
      const maximumMillis = unsigned(delegation.maximumMillis, `${delegationPath}.maximumMillis`);
      if (maximumMillis === 0) throw new BlueprintConversionError(`${delegationPath}.maximumMillis`, 'Delegation duration must be positive.');
      delegations.push({
        id: name(delegation.id, `${delegationPath}.id`), from: id,
        to: name(delegation.to, `${delegationPath}.to`),
        scope: array(delegation.scope, `${delegationPath}.scope`).map((action, actionIndex) => name(action, `${delegationPath}.scope[${actionIndex}]`)),
        maximum_millis: maximumMillis,
        requires: delegation.requires === undefined ? null : name(delegation.requires, `${delegationPath}.requires`),
      });
    }
    const unit = item.unit === undefined ? null : name(item.unit, `${path}.unit`);
    if (unit && !units.has(unit)) units.set(unit, { id: unit, parent: null, title: unit, summary: unit });
  return { id, unit, requires: requiredCredentials, title: id, summary: id };
  });
  return { units: [...units.values()], roles, credentials, delegations };
}

function permissions(doc: JsonObject): JsonObject {
  const entries: JsonObject[] = [];
  const collectionPurposes = new Map<string, string>();
  for (const [index, raw] of array(doc.collections ?? [], '$.collections').entries()) {
    const path = `$.collections[${index}]`;
    const collection = object(raw, path);
    collectionPurposes.set(name(collection.name, `${path}.name`), purposeTag(collection.purpose, `${path}.purpose`));
  }
  for (const [index, raw] of array(doc.permissions ?? [], '$.permissions').entries()) {
    const path = `$.permissions[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['role', 'collection', 'read', 'create', 'update', 'delete', 'fields', 'rowFilter']);
    const role = name(item.role, `${path}.role`);
    const collection = name(item.collection, `${path}.collection`);
    let rows: unknown = 'EveryRow';
    if (item.rowFilter !== undefined) {
      const predicate = object(item.rowFilter, `${path}.rowFilter`);
      if (Object.keys(predicate).length !== 1) {
        throw new BlueprintConversionError(`${path}.rowFilter`, 'A row filter must contain exactly one typed predicate expression.');
      }
      rows = { Where: predicate };
    }
    const namedFields = array(item.fields ?? [], `${path}.fields`)
      .map((field, fieldIndex) => name(field, `${path}.fields[${fieldIndex}]`).split('.'));
    const fields = namedFields.length ? { Only: namedFields } : 'EveryField';
    for (const [key, capability] of [['read', 'Read'], ['create', 'Insert'], ['update', 'Update'], ['delete', 'Delete']] as const) {
      if (item[key] !== true && item[key] !== false && item[key] !== undefined) {
        throw new BlueprintConversionError(`${path}.${key}`, 'Expected a boolean capability flag.');
      }
      if (item[key] === true) entries.push({
        role, collection, capability, fields, rows,
        purposes: capability === 'Read' ? [collectionPurposes.get(collection) ?? (() => {
          throw new BlueprintConversionError(`${path}.collection`, 'The read capability must name a declared collection with a purpose.');
        })()] : [],
      });
    }
  }
  return { entries };
}

function events(doc: JsonObject, declaredTypeNames: Set<string>): { definitions: JsonObject[]; payloadTypes: JsonObject[] } {
  const definitions: JsonObject[] = [];
  const payloadTypes: JsonObject[] = [];
  for (const [index, raw] of array(doc.events ?? [], '$.events').entries()) {
    const path = `$.events[${index}]`;
    const item = object(raw, path);
    onlyKeys(item, path, ['name', 'fields', 'audit', 'subscribers', 'summary']);
    const id = name(item.name, `${path}.name`);
    const payload = `${id}_payload`;
    if (declaredTypeNames.has(payload)) {
      throw new BlueprintConversionError(`${path}.name`, `The generated event payload type ${payload} conflicts with a declared type.`);
    }
    declaredTypeNames.add(payload);
    const fields = array(item.fields ?? [], `${path}.fields`).map((rawField, fieldIndex) => {
      const fieldPath = `${path}.fields[${fieldIndex}]`;
      const field = object(rawField, fieldPath);
      onlyKeys(field, fieldPath, ['name', 'kind', 'scale', 'target']);
      const fieldName = name(field.name, `${fieldPath}.name`);
  return { name: fieldName, ty: typeExpr(field.kind, field.scale, field.target, fieldPath), summary: fieldName };
    });
    const auditRaw = item.audit ?? 'Keep';
    if (auditRaw !== 'Keep' && auditRaw !== 'Expire') {
      throw new BlueprintConversionError(`${path}.audit`, 'Choose Keep or Expire for event audit policy.');
    }
    const subscribers = array(item.subscribers ?? [], `${path}.subscribers`).map((rawSub, subIndex) => {
      const subPath = `${path}.subscribers[${subIndex}]`;
      const sub = object(rawSub, subPath);
      onlyKeys(sub, subPath, ['targetKind', 'targetId', 'summary']);
      const targetKind = sub.targetKind;
      if (targetKind !== 'Workflow' && targetKind !== 'View' && targetKind !== 'Integration') {
        throw new BlueprintConversionError(`${subPath}.targetKind`, 'Choose Workflow, View, or Integration.');
      }
      const targetId = name(sub.targetId, `${subPath}.targetId`);
      const summary = typeof sub.summary === 'string' && sub.summary.trim() ? sub.summary.trim() : `${targetKind} ${targetId}`;
      return { target: { [targetKind]: targetId }, summary };
    });
    const summary = typeof item.summary === 'string' && item.summary.trim() ? item.summary.trim() : id;
    payloadTypes.push({ Record: { id: payload, fields, summary: `${id} event payload` } });
    definitions.push({ id, payload, audit: auditRaw, subscribers, summary });
  }
  return { definitions, payloadTypes };
}

function views(doc: JsonObject): JsonObject[] {
  const collectionPurposes = new Map<string, string>();
  for (const [index, raw] of array(doc.collections ?? [], '$.collections').entries()) {
    const path = `$.collections[${index}]`;
    const collection = object(raw, path);
    collectionPurposes.set(name(collection.name, `${path}.name`), purposeTag(collection.purpose, `${path}.purpose`));
  }
  const readRoles = new Map<string, Set<string>>();
  for (const [index, raw] of array(doc.permissions ?? [], '$.permissions').entries()) {
    const entry = object(raw, `$.permissions[${index}]`);
    if (entry.read === true) {
      const collection = name(entry.collection, `$.permissions[${index}].collection`);
      const role = name(entry.role, `$.permissions[${index}].role`);
      const roles = readRoles.get(collection) ?? new Set<string>();
      roles.add(role);
      readRoles.set(collection, roles);
    }
  }
  return array(doc.views ?? [], '$.views').flatMap((raw, index) => {
    const path = `$.views[${index}]`;
    const item = object(raw, path);
    if (item.name === 'Studio Interface' && item.studioUi !== undefined) return [];
    onlyKeys(item, path, ['name', 'collection', 'projection', 'filter', 'sort', 'aggregate', 'join', 'groupBy', 'limit', 'summary']);
    const id = name(item.name, `${path}.name`);
    const source = name(item.collection, `${path}.collection`);
    const purpose = collectionPurposes.get(source);
    if (!purpose) throw new BlueprintConversionError(`${path}.collection`, 'The view must read a declared collection with a purpose.');
    const expression = (raw: unknown, at: string): JsonObject => {
      const value = object(raw, at);
      if (Object.keys(value).length !== 1) throw new BlueprintConversionError(at, 'Use exactly one typed expression variant.');
      return value;
    };
    const fieldPath = (raw: unknown, at: string): string[] => {
      const value = name(raw, at).split('.');
      if (value.some((segment) => !/^[a-z][a-z0-9_]*$/.test(segment))) {
        throw new BlueprintConversionError(at, 'Use a dotted path of declared field names.');
      }
      return value;
    };
    const projection = array(item.projection ?? [], `${path}.projection`).map((rawField, fieldIndex) => {
      const fieldPath = `${path}.projection[${fieldIndex}]`;
      if (typeof rawField === 'string') {
        const field = name(rawField, fieldPath);
        if (field.includes('.')) throw new BlueprintConversionError(fieldPath, 'Nested projection needs an explicit alias and typed expression.');
  return { name: field, value: { Field: { base: { Bound: 'record' }, field } } };
      }
      const projected = object(rawField, fieldPath);
      onlyKeys(projected, fieldPath, ['name', 'value']);
  return { name: name(projected.name, `${fieldPath}.name`),
        value: expression(projected.value, `${fieldPath}.value`) };
    });
    const joins = array(item.join ?? [], `${path}.join`).map((rawJoin, index) => {
      const joinPath = `${path}.join[${index}]`;
      const join = object(rawJoin, joinPath);
      onlyKeys(join, joinPath, ['collection', 'alias', 'left', 'right', 'kind']);
      const kind = join.kind === undefined || join.kind === 'matched' ? 'Matched'
        : join.kind === 'optional' ? 'Optional' : null;
      if (!kind) throw new BlueprintConversionError(`${joinPath}.kind`, 'Choose matched or optional.');
  return { collection: name(join.collection, `${joinPath}.collection`),
        alias: name(join.alias, `${joinPath}.alias`),
        left: fieldPath(join.left, `${joinPath}.left`),
        right: fieldPath(join.right, `${joinPath}.right`), kind };
    });
    const functions: Record<string, string> = { count: 'Count', total: 'Total', smallest: 'Smallest', largest: 'Largest' };
    const aggregates = array(item.aggregate ?? [], `${path}.aggregate`).map((rawAggregate, index) => {
      const aggregatePath = `${path}.aggregate[${index}]`;
      const aggregate = object(rawAggregate, aggregatePath);
      onlyKeys(aggregate, aggregatePath, ['name', 'function', 'value']);
      const operation = typeof aggregate.function === 'string' ? functions[aggregate.function.toLowerCase()] : undefined;
      if (!operation) throw new BlueprintConversionError(`${aggregatePath}.function`, 'Choose count, total, smallest, or largest.');
      if (operation === 'Count' && aggregate.value !== undefined) {
        throw new BlueprintConversionError(`${aggregatePath}.value`, 'Count has no value expression.');
      }
  return { name: name(aggregate.name, `${aggregatePath}.name`), function: operation,
        value: operation === 'Count' ? null : expression(aggregate.value, `${aggregatePath}.value`) };
    });
    const groupBy = array(item.groupBy ?? [], `${path}.groupBy`)
      .map((rawField, index) => name(rawField, `${path}.groupBy[${index}]`));
    const limit = item.limit === undefined ? null : unsigned(item.limit, `${path}.limit`, 4294967295);
    const sort = array(item.sort ?? [], `${path}.sort`).map((rawSort, sortIndex) => {
      const sortPath = `${path}.sort[${sortIndex}]`;
      const entry = object(rawSort, sortPath);
      onlyKeys(entry, sortPath, ['field', 'direction']);
      if (entry.direction !== 'asc' && entry.direction !== 'desc') throw new BlueprintConversionError(`${sortPath}.direction`, 'Use asc or desc.');
  return { name: name(entry.field, `${sortPath}.field`), direction: entry.direction === 'asc' ? 'Ascending' : 'Descending' };
    });
    return [{
      id, source, joins, projection,
      filter: item.filter === undefined ? null : expression(item.filter, `${path}.filter`),
      group_by: groupBy, aggregates,
      sort, limit, purposes: [purpose], roles: [...(readRoles.get(source) ?? [])],
      summary: item.summary === undefined ? id : name(item.summary, `${path}.summary`),
    }];
  });
}

function studioInterface(doc: JsonObject): JsonObject | null {
  const sourceViews = array(doc.views ?? [], '$.views');
  const stored = sourceViews.map((raw, index) => ({ item: object(raw, `$.views[${index}]`), index }))
    .filter(({ item }) => item.name === 'Studio Interface' && item.studioUi !== undefined);
  if (!stored.length) return null;
  if (stored.length !== 1) throw new BlueprintConversionError('$.views', 'Keep exactly one Studio Interface entry.');
  const path = `$.views[${stored[0].index}].studioUi`;
  const ui = object(stored[0].item.studioUi, path);
  onlyKeys(ui, path, ['pages', 'activePageId', 'elementsByPage', 'layoutByPage', 'bindings', 'themeTokens', 'conflictRulesByPage', 'accessibilityPassed']);
  const elementsByPage = object(ui.elementsByPage, `${path}.elementsByPage`);
  const layoutByPage = object(ui.layoutByPage, `${path}.layoutByPage`);
  const bindings = object(ui.bindings ?? {}, `${path}.bindings`);
  const allRoles = array(doc.identities ?? [], '$.identities').map((raw, index) => name(object(raw, `$.identities[${index}]`).name, `$.identities[${index}].name`));
  const declaredActions = new Set(array(doc.actions ?? [], '$.actions').map((raw, index) => name(object(raw, `$.actions[${index}]`).name, `$.actions[${index}].name`)));
  const actionRoles = new Map<string, Set<string>>();
  for (const [index, raw] of array(doc.actions ?? [], '$.actions').entries()) {
    const action = object(raw, `$.actions[${index}]`);
    actionRoles.set(name(action.name, `$.actions[${index}].name`), new Set(array(action.permittedRoles ?? [], `$.actions[${index}].permittedRoles`)
      .map((role, roleIndex) => name(role, `$.actions[${index}].permittedRoles[${roleIndex}]`))));
  }
  const declaredCollections = new Set(array(doc.collections ?? [], '$.collections').map((raw, index) => name(object(raw, `$.collections[${index}]`).name, `$.collections[${index}].name`)));
  const viewDefinitions = new Map<string, JsonObject>();
  for (const [index, raw] of sourceViews.entries()) {
    const view = object(raw, `$.views[${index}]`);
    if (view.name === 'Studio Interface' && view.studioUi !== undefined) continue;
    viewDefinitions.set(name(view.name, `$.views[${index}].name`), view);
  }
  const declaredViews = new Set(viewDefinitions.keys());
  const projectedSourceFields = (view: JsonObject): Set<string> => {
    const fields = new Set<string>();
    for (const projected of array(view.projection ?? [], '$.views[].projection')) {
      if (typeof projected === 'string') { fields.add(projected); continue; }
      const item = object(projected, '$.views[].projection[]');
      const field = (item.value as JsonObject | undefined)?.Field as JsonObject | undefined;
      if (field?.base && (field.base as JsonObject).Bound === 'record'
        && field.field === item.name && typeof item.name === 'string') fields.add(item.name);
    }
    return fields;
  };
  const conditionFields = (expression: JsonObject, at: string): Set<string> => {
    const found = new Set<string>();
    const visit = (node: unknown, nested = false): void => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return;
      const current = node as JsonObject;
      if (current.Bound === 'record' && !nested) {
        throw new BlueprintConversionError(at, 'A visibility condition must name record fields, not the whole record.');
      }
      const field = current.Field as JsonObject | undefined;
      if (field) {
        if ((field.base as JsonObject | undefined)?.Bound === 'record') {
          if (typeof field.field === 'string') found.add(field.field);
        } else visit(field.base, true);
        return;
      }
      for (const value of Object.values(current)) visit(value);
    };
    visit(expression);
    return found;
  };
  const readable = new Map<string, Set<string>>();
  for (const [index, raw] of array(doc.permissions ?? [], '$.permissions').entries()) {
    const permission = object(raw, `$.permissions[${index}]`);
    if (permission.read === true) {
      const collection = name(permission.collection, `$.permissions[${index}].collection`);
      const role = name(permission.role, `$.permissions[${index}].role`);
      const roles = readable.get(collection) ?? new Set<string>();
      roles.add(role);
      readable.set(collection, roles);
    }
  }
  const kindMap: Record<string, string> = { TextField: 'TextInput', Table: 'Table', Navbar: 'Navbar' };
  const knownKinds = new Set(['Heading', 'Text', 'Button', 'Textarea', 'Checkbox', 'Switch', 'Select', 'Card', 'Divider', 'Chip', 'Alert', 'Stat', 'Form', 'LoginBox', 'Hero', 'Navbar', 'Footer', 'PricingCard', 'FeatureList', 'TextInput', 'Table']);
  const translations: Array<[string, string]> = [['breakpoint.phone', 'Phone'], ['breakpoint.tablet', 'Tablet'], ['breakpoint.desktop', 'Desktop']];
  const conflictRules: JsonObject[] = [];
  const conflictByCollection = new Map<string, string>();
  const configuredRules = object(ui.conflictRulesByPage ?? {}, `${path}.conflictRulesByPage`);
  const seenPages = new Set<string>();
  const seenElements = new Set<string>();
  const screens = array(ui.pages, `${path}.pages`).map((rawPage, pageIndex) => {
    const pagePath = `${path}.pages[${pageIndex}]`;
    const page = object(rawPage, pagePath);
    onlyKeys(page, pagePath, ['id', 'name', 'kind', 'collection', 'roles', 'action']);
    const id = name(page.id, `${pagePath}.id`);
    if (!/^[a-z][a-z0-9_]*$/.test(id)) throw new BlueprintConversionError(`${pagePath}.id`, 'Screen IDs use lower-case letters, digits, and underscores and start with a letter.');
    if (seenPages.has(id)) throw new BlueprintConversionError(`${pagePath}.id`, 'Two screens share this ID.');
    seenPages.add(id);
    const title = name(page.name, `${pagePath}.name`);
    const titleKey = `screen.${id}.title`;
    translations.push([titleKey, title]);
    const layout = array(layoutByPage[id] ?? [], `${path}.layoutByPage.${id}`);
    const positions = new Map(layout.map((rawPosition, position) => {
      const entry = object(rawPosition, `${path}.layoutByPage.${id}[${position}]`);
      return [name(entry.i, `${path}.layoutByPage.${id}[${position}].i`), entry] as const;
    }));
    if (positions.size !== layout.length) throw new BlueprintConversionError(`${path}.layoutByPage.${id}`, 'Two placements share a component ID.');
    let screenCollection: string | null = page.collection === undefined ? null : name(page.collection, `${pagePath}.collection`);
    let screenAction: string | null = page.action === undefined ? null : name(page.action, `${pagePath}.action`);
    if (screenCollection && !declaredCollections.has(screenCollection)) throw new BlueprintConversionError(`${pagePath}.collection`, 'The screen collection must be declared.');
    if (screenAction && !declaredActions.has(screenAction)) throw new BlueprintConversionError(`${pagePath}.action`, 'The screen action must be declared.');
    const boundCollections = new Set<string>();
    const components = array(elementsByPage[id] ?? [], `${path}.elementsByPage.${id}`).map((rawElement, elementIndex) => {
      const elementPath = `${path}.elementsByPage.${id}[${elementIndex}]`;
      const element = object(rawElement, elementPath);
      onlyKeys(element, elementPath, ['id', 'type', 'props']);
      const elementId = name(element.id, `${elementPath}.id`);
      if (seenElements.has(elementId)) throw new BlueprintConversionError(`${elementPath}.id`, 'Component IDs must be unique across screens.');
      seenElements.add(elementId);
      const sourceKind = name(element.type, `${elementPath}.type`);
      const component = kindMap[sourceKind] ?? sourceKind;
      if (!knownKinds.has(component)) throw new BlueprintConversionError(`${elementPath}.type`, 'This component has no typed chain interface variant.');
      const props = object(element.props ?? {}, `${elementPath}.props`);
      const properties = Object.entries(props).sort(([left], [right]) => left.localeCompare(right)).map(([key, value], propertyIndex) => {
        if (value === undefined) throw new BlueprintConversionError(`${elementPath}.props.${key}`, 'A component property needs a JSON value.');
  return { name: `studio_prop_${propertyIndex}`, value: stableJson([key, value]) };
      });
      const position = positions.get(elementId);
      if (!position) throw new BlueprintConversionError(elementPath, 'The component has no saved layout placement.');
      properties.push({ name: 'studio_layout', value: stableJson(position) });
      const baseSpan = unsigned(position.w, `${elementPath}.layout.w`, 12);
      if (baseSpan === 0) throw new BlueprintConversionError(`${elementPath}.layout.w`, 'A component must span at least one column.');
      const overrides = ([['mobile', 'phone', 4], ['tablet', 'tablet', 8], ['desktop', 'desktop', 12]] as const)
        .map(([studio, breakpoint, columns]) => {
          const hidden = props[`hideOn_${studio}`];
          if (hidden !== undefined && typeof hidden !== 'boolean') {
            throw new BlueprintConversionError(`${elementPath}.props.hideOn_${studio}`, 'Visibility must be true or false.');
          }
          const chosen = props[`cols_${studio}`] === undefined ? Math.min(baseSpan, columns)
            : unsigned(props[`cols_${studio}`], `${elementPath}.props.cols_${studio}`, columns);
          if (chosen === 0) throw new BlueprintConversionError(`${elementPath}.props.cols_${studio}`, 'A visible component needs at least one column.');
  return { breakpoint, visible: hidden !== true, span: chosen, order: unsigned(elementIndex, `${elementPath}.order`, 65535) };
        });
      const selectedBinding = bindings[elementId] && typeof bindings[elementId] === 'object'
        ? bindings[elementId] as JsonObject : null;
      const bindingRef = typeof selectedBinding?.ref === 'string' ? selectedBinding.ref : '';
      const boundView = selectedBinding?.kind === 'view' ? viewDefinitions.get(bindingRef) : undefined;
      const viewCollection = boundView && typeof boundView.collection === 'string' ? boundView.collection : null;
      const visibilityCollection = viewCollection
        ?? (selectedBinding?.kind === 'list' ? bindingRef.replace(/\[\]$/, '')
          : selectedBinding?.kind === 'value' || selectedBinding?.kind === 'text' ? bindingRef.split('.')[0] : null)
        ?? screenCollection;
      const visibility: JsonObject[] = [];
      if (props.visibilityRole !== undefined && props.visibilityRole !== 'all') {
        const role = name(props.visibilityRole, `${elementPath}.props.visibilityRole`);
        if (!allRoles.includes(role)) throw new BlueprintConversionError(`${elementPath}.props.visibilityRole`, 'Declare this role in Identities before using it for visibility.');
        visibility.push({ ForRoles: [role] });
      }
      if (props.visibilityWorkflowState !== undefined && props.visibilityWorkflowState !== '') {
        const state = name(props.visibilityWorkflowState, `${elementPath}.props.visibilityWorkflowState`);
        const matches = array(doc.workflows ?? [], '$.workflows').map((rawWorkflow, workflowIndex) =>
          object(rawWorkflow, `$.workflows[${workflowIndex}]`)).filter((workflow) =>
          (!visibilityCollection || workflow.collection === visibilityCollection)
          && Array.isArray(workflow.states) && workflow.states.includes(state));
        if (matches.length !== 1) throw new BlueprintConversionError(`${elementPath}.props.visibilityWorkflowState`,
          'Name a state belonging to exactly one workflow on this screen.');
        if (boundView) {
          if (array(boundView.aggregate ?? [], '$.views[].aggregate').length > 0) {
            throw new BlueprintConversionError(`${elementPath}.props.visibilityWorkflowState`,
              'A grouped view has no individual record state for this visibility rule.');
          }
          const stateField = String(matches[0].stateField ?? '').split('.');
          if (stateField.length !== 1 || !projectedSourceFields(boundView).has(stateField[0])) {
            throw new BlueprintConversionError(`${elementPath}.props.visibilityWorkflowState`,
              'Project the workflow state field under its own name in the bound view.');
          }
        }
        visibility.push({ InStates: { workflow: name(matches[0].name, '$.workflows[].name'), states: [state] } });
      }
      if (props.visibilityDataCondition !== undefined && props.visibilityDataCondition !== '') {
        const source = name(props.visibilityDataCondition, `${elementPath}.props.visibilityDataCondition`);
        if (!visibilityCollection) throw new BlueprintConversionError(`${elementPath}.props.visibilityDataCondition`,
          'A data visibility condition needs a collection bound to this screen.');
        const expression = visibilityExpression(source, `${elementPath}.props.visibilityDataCondition`);
        if (boundView) {
          if (array(boundView.aggregate ?? [], '$.views[].aggregate').length > 0) {
            throw new BlueprintConversionError(`${elementPath}.props.visibilityDataCondition`,
              'A grouped view has no individual record for this visibility rule.');
          }
          const projected = projectedSourceFields(boundView);
          for (const field of conditionFields(expression, `${elementPath}.props.visibilityDataCondition`)) {
            if (!projected.has(field)) throw new BlueprintConversionError(`${elementPath}.props.visibilityDataCondition`,
              `Project field ${field} under its own name in the bound view for this condition.`);
          }
        }
        visibility.push({ WhenValue: expression });
      }
      let binding: unknown = null;
      if (bindings[elementId] !== undefined && bindings[elementId] !== null) {
        const selected = object(bindings[elementId], `${path}.bindings.${elementId}`);
        onlyKeys(selected, `${path}.bindings.${elementId}`, ['kind', 'ref']);
        const ref = name(selected.ref, `${path}.bindings.${elementId}.ref`);
        if (selected.kind === 'action') {
          if (!declaredActions.has(ref)) throw new BlueprintConversionError(`${path}.bindings.${elementId}.ref`, 'Declare this action in the Blueprint before binding the component.');
          binding = { Action: ref };
          screenAction ??= ref;
        } else if (selected.kind === 'view') {
          if (!declaredViews.has(ref)) throw new BlueprintConversionError(`${path}.bindings.${elementId}.ref`, 'Declare this view in the Blueprint before binding the component.');
          binding = { View: ref };
          screenCollection ??= viewCollection;
        } else if (selected.kind === 'list' || ref.endsWith('[]')) {
          const collection = ref.replace(/\[\]$/, '');
          if (!declaredCollections.has(collection)) throw new BlueprintConversionError(`${path}.bindings.${elementId}.ref`, 'The list binding must name a declared collection.');
          binding = { Collection: collection };
          screenCollection ??= collection;
          boundCollections.add(collection);
        } else if (selected.kind === 'value' || selected.kind === 'text') {
          const separator = ref.indexOf('.');
          if (separator < 1) throw new BlueprintConversionError(`${path}.bindings.${elementId}.ref`, 'A value binding must name a collection and field.');
          const collection = ref.slice(0, separator);
          if (!declaredCollections.has(collection)) throw new BlueprintConversionError(`${path}.bindings.${elementId}.ref`, 'The field binding must name a declared collection.');
          binding = { Field: { collection, field: ref.slice(separator + 1).split('.') } };
          screenCollection ??= collection;
          boundCollections.add(collection);
        } else throw new BlueprintConversionError(`${path}.bindings.${elementId}.kind`, 'Choose action, view, list, value, or text.');
      }
  return { id: elementId, component, binding, label_key: null, visibility, overrides, properties, children: [] };
    });
    for (const placed of positions.keys()) if (!components.some((component) => component.id === placed)) {
      throw new BlueprintConversionError(`${path}.layoutByPage.${id}`, `Placement ${placed} has no component.`);
    }
    const rule = configuredRules[id];
    if (rule !== undefined) {
      if (!screenCollection) throw new BlueprintConversionError(`${path}.conflictRulesByPage.${id}`, 'An offline conflict rule needs a collection binding on its screen.');
      const resolution = rule === 'server-wins' ? 'KeepStored' : rule === 'client-wins' ? 'TakeCaptured' : rule === 'manual-merge' ? 'AskAPerson' : null;
      if (!resolution) throw new BlueprintConversionError(`${path}.conflictRulesByPage.${id}`, 'Choose server-wins, client-wins, or manual-merge; latest-timestamp needs a declared timestamp field.');
      const previousRule = conflictByCollection.get(screenCollection);
      if (previousRule && previousRule !== resolution) throw new BlueprintConversionError(`${path}.conflictRulesByPage.${id}`, 'Screens of one collection must use the same offline conflict rule.');
      if (!previousRule) {
        conflictByCollection.set(screenCollection, resolution);
        conflictRules.push({ collection: screenCollection, resolution, statement: `${title} resolves offline conflicts by ${String(rule)}.` });
      }
    }
    const screenKind = page.kind === undefined ? 'Custom' : ({ list: 'List', detail: 'Detail', create: 'Create', edit: 'Edit', approval: 'Approval', custom: 'Custom' } as Record<string, string>)[String(page.kind)];
    if (!screenKind) throw new BlueprintConversionError(`${pagePath}.kind`, 'Choose list, detail, create, edit, approval, or custom.');
    if (['Create', 'Edit', 'Approval'].includes(screenKind) && !screenAction) throw new BlueprintConversionError(`${pagePath}.action`, 'A writing screen needs a declared Blueprint action.');
    if (screenCollection && !['Create', 'Edit', 'Approval'].includes(screenKind)) boundCollections.add(screenCollection);
    const requestedRoles = page.roles === undefined ? allRoles : array(page.roles, `${pagePath}.roles`).map((role, position) => name(role, `${pagePath}.roles[${position}]`));
    const roles = requestedRoles.filter((role) => allRoles.includes(role)
      && (!screenAction || actionRoles.get(screenAction)?.has(role) === true)
      && (['Create', 'Edit', 'Approval'].includes(screenKind) || [...boundCollections].every((collection) => readable.get(collection)?.has(role) === true)));
    if (!roles.length) throw new BlueprintConversionError(pagePath, 'No declared role can read every collection bound on this screen.');
  return { id, kind: screenKind, route: `/${id}`, collection: screenCollection, workflow: null, action: screenAction,
      roles, title_key: titleKey, components, offline_capture: rule !== undefined };
  });
  if (ui.activePageId !== undefined && !seenPages.has(String(ui.activePageId))) throw new BlueprintConversionError(`${path}.activePageId`, 'The active page must name a declared screen.');
  for (const pageId of Object.keys(elementsByPage)) if (!seenPages.has(pageId)) throw new BlueprintConversionError(`${path}.elementsByPage.${pageId}`, 'This page is not declared.');
  for (const pageId of Object.keys(layoutByPage)) if (!seenPages.has(pageId)) throw new BlueprintConversionError(`${path}.layoutByPage.${pageId}`, 'This page is not declared.');
  for (const elementId of Object.keys(bindings)) if (!seenElements.has(elementId)) throw new BlueprintConversionError(`${path}.bindings.${elementId}`, 'The bound component is absent.');
  const theme = object(ui.themeTokens ?? {}, `${path}.themeTokens`);
  onlyKeys(theme, `${path}.themeTokens`, ['primaryColor', 'backgroundColor', 'fontSizeScale', 'spacingUnit']);
  const tokens = (values: Record<string, string>) => Object.entries(values).map(([name, value]) => ({ name, value }));
  const colourLight = { brand_primary: '#004AAD', on_brand_primary: '#FFFFFF', brand_accent: '#EEC000', on_brand_accent: '#1A1A1A', brand_positive: '#30B700', panel: '#9BB7D4', surface: '#FFFFFF', surface_raised: '#F4F7FB', text_primary: '#12233A', text_secondary: '#45586F', border: '#C3D3E4', warning: '#A35B00', critical: '#B3261E', focus_ring: '#004AAD' };
  if (theme.primaryColor !== undefined) colourLight.brand_primary = name(theme.primaryColor, `${path}.themeTokens.primaryColor`);
  if (theme.backgroundColor !== undefined) colourLight.surface = name(theme.backgroundColor, `${path}.themeTokens.backgroundColor`);
  const typeScale = { family: 'Inter, system-ui, sans-serif', monospace_family: 'ui-monospace, monospace', size_display: '40px', size_title: '30px', size_heading: '24px', size_subheading: '20px', size_body: '16px', size_supporting: '14px', size_label: '13px' };
  if (theme.fontSizeScale !== undefined) {
    if (typeof theme.fontSizeScale !== 'number' || !Number.isFinite(theme.fontSizeScale) || theme.fontSizeScale < 0.75 || theme.fontSizeScale > 1.5) {
      throw new BlueprintConversionError(`${path}.themeTokens.fontSizeScale`, 'Choose a finite type scale from 0.75 to 1.5.');
    }
    typeScale.size_body = `${(theme.fontSizeScale * 16).toFixed(2)}px`;
  }
  const spacing = { unit: '8px', step_hair: '2px', step_tight: '4px', step_snug: '8px', step_normal: '16px', step_roomy: '24px', step_wide: '32px', step_section: '48px' };
  if (theme.spacingUnit !== undefined) spacing.unit = `${unsigned(theme.spacingUnit, `${path}.themeTokens.spacingUnit`, 256)}px`;
  return { screens, theme: { colour_light: tokens(colourLight), colour_dark: tokens({ brand_primary: '#7FA9E6', on_brand_primary: '#06152B', brand_accent: '#EEC000', on_brand_accent: '#1A1A1A', brand_positive: '#69D34A', panel: '#1B2F48', surface: '#06152B', surface_raised: '#0F2440', text_primary: '#F2F6FB', text_secondary: '#B9C8DA', border: '#28425F', warning: '#F0B429', critical: '#FF8A80', focus_ring: '#7FA9E6' }), type_scale: tokens(typeScale), spacing: tokens(spacing) },
    breakpoints: [{ id: 'phone', min_width: 0, columns: 4, label_key: 'breakpoint.phone' }, { id: 'tablet', min_width: 600, columns: 8, label_key: 'breakpoint.tablet' }, { id: 'desktop', min_width: 1024, columns: 12, label_key: 'breakpoint.desktop' }],
    translations: [{ language: 'en', entries: translations.sort(([left], [right]) => left.localeCompare(right)) }], conflict_rules: conflictRules, default_language: 'en' };
}

export interface BlueprintProjectMetadata {
  name: string;
  summary: string;
  owner: string;
  revision: number;
}

export function studioToChainBlueprint(input: unknown, project?: BlueprintProjectMetadata): JsonObject {
  const doc = object(input, '$');
  if (!('schemaVersion' in doc)) return doc;
  onlyKeys(doc, '$', [
    'schemaVersion', 'meta', 'types', 'collections', 'identities', 'permissions',
    'rules', 'actions', 'workflows', 'events', 'views', 'integrations', 'governance',
    'economics', 'outcomes', 'modules', 'links', 'composedBlocks',
  ]);
  if (doc.schemaVersion !== '1.0.0' && doc.schemaVersion !== '1.1.0' && doc.schemaVersion !== '1.2.0') {
    throw new BlueprintConversionError('$.schemaVersion', 'Migrate the Studio document to schema 1.2.');
  }
  const meta = doc.meta === undefined ? {} : object(doc.meta, '$.meta');
  onlyKeys(meta, '$.meta', ['name', 'summary', 'description', 'owner', 'version', 'substrate']);
  const version: JsonObject = meta.version === undefined || typeof meta.version === 'number'
    ? { revision: meta.version ?? project?.revision }
    : object(meta.version, '$.meta.version');
  onlyKeys(version, '$.meta.version', ['schema', 'revision']);
  if (version.schema !== undefined) {
    const schema = object(version.schema, '$.meta.version.schema');
    onlyKeys(schema, '$.meta.version.schema', ['major', 'minor', 'patch']);
    if (schema.major !== 1 || ![0, 1, 2].includes(Number(schema.minor)) || schema.patch !== 0) {
      throw new BlueprintConversionError('$.meta.version.schema', 'Migrate this metadata schema to Blueprint 1.2.');
    }
  }
  if (typeof version.revision !== 'number' || !Number.isInteger(version.revision) || version.revision < 1) {
    throw new BlueprintConversionError('$.meta.version.revision', 'Revision must be a positive whole number.');
  }
  if (meta.substrate !== undefined && meta.substrate !== 'Native' && meta.substrate !== 'native') {
    throw new BlueprintConversionError('$.meta.substrate', 'Choose the execution target in deployment build state.');
  }
  const contributions = sourceContributions(doc);
  const selectedComposition = composition(doc, contributions);
  const hasComposition = ['outcomes', 'modules', 'links', 'contributions'].some(
    (section) => Array.isArray(selectedComposition[section]) && (selectedComposition[section] as unknown[]).length > 0,
  );
  const sourceCollections = array(doc.collections ?? [], '$.collections');
  const fieldEncryption = encryptedFields(sourceCollections);
  const sourceTypes = array(doc.types ?? [], '$.types');
  const declaredTypeNames = new Set(sourceTypes.map((entry, index) => name(object(entry, `$.types[${index}]`).name, `$.types[${index}].name`)));
  const convertedEvents = events(doc, declaredTypeNames);
  const collectionFields = new Map<string, JsonObject[]>();
  for (const [index, raw] of sourceCollections.entries()) {
    const entry = object(raw, `$.collections[${index}]`);
    const recordType = name(entry.recordType, `$.collections[${index}].recordType`);
    const wholePayload = entry.privacyClass === 'encrypted' || entry.privacyClass === 'encrypted_payload';
    const primary = wholePayload ? name(entry.primaryKey, `$.collections[${index}].primaryKey`) : '';
    const fields = array(entry.fields ?? [], `$.collections[${index}].fields`)
      .map((field, fieldIndex) => {
        const declared = object(field, `$.collections[${index}].fields[${fieldIndex}]`);
        return wholePayload && declared.name !== primary ? { ...declared, private: true } : declared;
      });
    if (fields.length > 0) collectionFields.set(recordType, fields);
  }
  const selectedInterface = studioInterface(doc);
  return {
    meta: {
      name: name(meta.name ?? project?.name, '$.meta.name'),
      summary: name(meta.summary ?? meta.description ?? project?.summary, '$.meta.summary'),
      owner: name(meta.owner ?? project?.owner, '$.meta.owner'),
      version: { schema: { major: 1, minor: 2, patch: 0 }, revision: Number(version.revision) },
      substrate: 'Native',
    },
    types: [...sourceTypes.map((entry, index) => studioType(entry, index, collectionFields)), ...convertedEvents.payloadTypes],
    collections: sourceCollections.map(studioCollection),
    ...(fieldEncryption.length ? { encrypted_fields: fieldEncryption } : {}),
    identities: identities(doc),
    permissions: permissions(doc),
    rules: rules(doc),
    actions: actions(doc), workflows: workflows(doc), events: convertedEvents.definitions, views: views(doc),
    integrations: integrations(doc),
    governance: governance(doc),
    economics: economics(doc),
    blocks: blocks(doc),
    ...(selectedInterface !== null ? { interface: selectedInterface } : {}),
    ...(hasComposition ? { composition: selectedComposition } : {}),
  };
}
