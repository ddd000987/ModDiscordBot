import type { ConfigField } from '@moddiscordbot/sdk';

function matchesFieldJsType(field: ConfigField, value: unknown): boolean {
  switch (field.type) {
    case 'string':
    case 'text':
    case 'select':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

/**
 * Merge a plugin's raw config with defaults from its `configSchema`.
 * All unknown keys from `raw` pass through untouched. For each schema field whose
 * raw value is missing or of the wrong JS type, the field's `default` is used (or
 * the key is omitted when no default is defined).
 */
export function applyConfigDefaults(
  schema: ConfigField[] | undefined,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...raw };
  if (!schema || schema.length === 0) {
    return result;
  }

  for (const field of schema) {
    const hasValue = Object.prototype.hasOwnProperty.call(raw, field.key);
    const rawValue = raw[field.key];
    if (hasValue && matchesFieldJsType(field, rawValue)) {
      result[field.key] = rawValue;
    } else if (field.default !== undefined) {
      result[field.key] = field.default;
    } else {
      delete result[field.key];
    }
  }

  return result;
}

/**
 * Validate a map of config values against a plugin's `configSchema`.
 * Returns a map of `key -> errorCode` (`'unknown'`, `'type'`, `'required'`,
 * `'min'`, `'max'`, `'integer'`, `'option'`). An empty map means valid.
 * `null` (or `undefined`) for a non-required field means "unset" and is valid.
 */
export function validateConfigValues(
  schema: ConfigField[],
  values: Record<string, unknown>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const byKey = new Map<string, ConfigField>(schema.map((field) => [field.key, field]));

  for (const key of Object.keys(values)) {
    if (!byKey.has(key)) {
      errors[key] = 'unknown';
    }
  }

  for (const field of schema) {
    const value = values[field.key];
    if (value === null || value === undefined) {
      if (field.required) {
        errors[field.key] = 'required';
      }
      continue;
    }

    switch (field.type) {
      case 'string':
      case 'text': {
        if (typeof value !== 'string') {
          errors[field.key] = 'type';
        } else if (field.required && value.trim().length === 0) {
          errors[field.key] = 'required';
        }
        break;
      }
      case 'number': {
        if (typeof value !== 'number' || !Number.isFinite(value)) {
          errors[field.key] = 'type';
        } else if (field.integer && !Number.isInteger(value)) {
          errors[field.key] = 'integer';
        } else if (field.min !== undefined && value < field.min) {
          errors[field.key] = 'min';
        } else if (field.max !== undefined && value > field.max) {
          errors[field.key] = 'max';
        }
        break;
      }
      case 'boolean': {
        if (typeof value !== 'boolean') {
          errors[field.key] = 'type';
        }
        break;
      }
      case 'select': {
        if (typeof value !== 'string') {
          errors[field.key] = 'type';
        } else if (value === '' && field.required) {
          errors[field.key] = 'required';
        } else if (!(field.options ?? []).some((opt) => opt.value === value)) {
          errors[field.key] = 'option';
        }
        break;
      }
    }
  }

  return errors;
}
