import type {
  ModuleParamIssue,
  ModuleParamSchema,
  ModuleParamValidationResult,
  RawModuleParamProperty,
} from './types.js';

function matchesType(value: unknown, expected: string): boolean {
  switch (expected) {
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'array':
      return Array.isArray(value);
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'null':
      return value === null;
    default:
      return true;
  }
}

function validateValue(
  value: unknown,
  spec: RawModuleParamProperty,
  fieldPath: string,
  issues: ModuleParamIssue[],
): void {
  if (spec.type) {
    const allowed = Array.isArray(spec.type) ? spec.type : [spec.type];
    if (!allowed.some((t) => matchesType(value, t))) {
      issues.push({
        path: fieldPath,
        message: `Expected ${allowed.join(' | ')} but received ${Array.isArray(value) ? 'array' : typeof value}.`,
      });
      return;
    }
  }

  if (Array.isArray(spec.enum) && spec.enum.length > 0 && !spec.enum.includes(value)) {
    issues.push({
      path: fieldPath,
      message: `Value must be one of: ${spec.enum.join(', ')}.`,
    });
  }

  if (typeof value === 'string') {
    if (typeof spec.minLength === 'number' && value.length < spec.minLength) {
      issues.push({
        path: fieldPath,
        message: `Length must be at least ${spec.minLength}.`,
      });
    }
    if (typeof spec.maxLength === 'number' && value.length > spec.maxLength) {
      issues.push({
        path: fieldPath,
        message: `Length must be at most ${spec.maxLength}.`,
      });
    }
    if (typeof spec.pattern === 'string') {
      try {
        const re = new RegExp(spec.pattern);
        if (!re.test(value)) {
          issues.push({
            path: fieldPath,
            message: `Value does not match required pattern ${spec.pattern}.`,
          });
        }
      } catch {
        // Ignore invalid regex in seed schema
      }
    }
  }

  if (typeof value === 'number') {
    if (typeof spec.minimum === 'number' && value < spec.minimum) {
      issues.push({
        path: fieldPath,
        message: `Value must be at least ${spec.minimum}.`,
      });
    }
    if (typeof spec.maximum === 'number' && value > spec.maximum) {
      issues.push({
        path: fieldPath,
        message: `Value must be at most ${spec.maximum}.`,
      });
    }
  }

  if (Array.isArray(value) && spec.items) {
    value.forEach((item, idx) => validateValue(item, spec.items!, `${fieldPath}[${idx}]`, issues));
  }

  if (value && typeof value === 'object' && !Array.isArray(value) && spec.properties) {
    const obj = value as Record<string, unknown>;
    if (Array.isArray(spec.required)) {
      for (const reqKey of spec.required) {
        if (!(reqKey in obj) || obj[reqKey] === undefined) {
          issues.push({ path: `${fieldPath}.${reqKey}`, message: 'Field is required.' });
        }
      }
    }
    for (const [k, propSpec] of Object.entries(spec.properties)) {
      if (k in obj && obj[k] !== undefined) {
        validateValue(obj[k], propSpec, `${fieldPath}.${k}`, issues);
      }
    }
  }
}

export function validateModuleParams(
  schema: ModuleParamSchema | null,
  params: unknown,
): ModuleParamValidationResult {
  const issues: ModuleParamIssue[] = [];
  if (params === null || typeof params !== 'object' || Array.isArray(params)) {
    return {
      valid: false,
      issues: [{ path: '$', message: 'Module parameters must be a JSON object.' }],
    };
  }
  const input = params as Record<string, unknown>;
  if (!schema) {
    return { valid: true, issues: [] };
  }

  if (schema.properties && typeof schema.properties === 'object') {
    if (Array.isArray(schema.required)) {
      for (const reqKey of schema.required) {
        if (!(reqKey in input) || input[reqKey] === undefined) {
          issues.push({ path: reqKey, message: 'Field is required.' });
        }
      }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(input)) {
        if (!(key in schema.properties)) {
          issues.push({ path: key, message: `Unknown parameter "${key}".` });
        }
      }
    }
    for (const [key, spec] of Object.entries(schema.properties)) {
      if (key in input && input[key] !== undefined) {
        validateValue(input[key], spec, key, issues);
      }
    }
    return { valid: issues.length === 0, issues };
  }

  if (Array.isArray(schema.fields)) {
    for (const field of schema.fields) {
      const value = input[field.name];
      if (field.required && (value === undefined || value === null || value === '')) {
        issues.push({ path: field.name, message: 'Field is required.' });
        continue;
      }
      if (value !== undefined) {
        validateValue(
          value,
          {
            type: field.type,
            enum: field.enum,
            minimum: field.min,
            maximum: field.max,
          },
          field.name,
          issues,
        );
      }
    }
  }

  return { valid: issues.length === 0, issues };
}
