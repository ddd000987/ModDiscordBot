// src/env.ts
import fs from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
function prepareEnvironment(baseDir, env = process.env) {
  const envFile = path.join(baseDir, ".env");
  if (fs.existsSync(envFile)) {
    const values = parseEnv(fs.readFileSync(envFile, "utf8"));
    for (const [key, value] of Object.entries(values)) {
      if (env[key] === void 0 && value !== void 0) {
        env[key] = value;
      }
    }
  }
  env.MODDISCORDBOT_DATA ||= path.join(baseDir, "data");
  env.MODDISCORDBOT_LOW_MEMORY ||= "1";
}

// ../../packages/store/src/catalog.ts
import fs2 from "node:fs";
import path2 from "node:path";
import { API_VERSION } from "@moddiscordbot/sdk";

// ../../packages/store/src/semver.ts
var SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function parseSemver(version) {
  const match = SEMVER_RE.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}
function isValidSemver(version) {
  return parseSemver(version) !== null;
}
function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid semver comparison: "${a}" vs "${b}"`);
  }
  for (let i2 = 0; i2 < 3; i2 += 1) {
    if (pa[i2] < pb[i2]) return -1;
    if (pa[i2] > pb[i2]) return 1;
  }
  return 0;
}
function satisfiesRange(version, range) {
  const trimmed = range.trim();
  const v = parseSemver(version);
  if (!v) return false;
  if (trimmed === "*") {
    return true;
  }
  if (trimmed.startsWith("^")) {
    const base = parseSemver(trimmed.slice(1));
    if (!base) return false;
    if (compareSemver(version, trimmed.slice(1)) < 0) return false;
    if (base[0] > 0) return v[0] === base[0];
    if (base[1] > 0) return v[0] === 0 && v[1] === base[1];
    return v[0] === 0 && v[1] === 0 && v[2] === base[2];
  }
  const exact = parseSemver(trimmed);
  if (!exact) return false;
  return v[0] === exact[0] && v[1] === exact[1] && v[2] === exact[2];
}
function isNewerVersion(candidate, current) {
  const pc = parseSemver(candidate);
  const pi = parseSemver(current);
  if (!pc || !pi) return false;
  return compareSemver(candidate, current) > 0;
}

// ../../packages/store/src/catalog.ts
var STORE_CACHE_FILE = "store-cache.json";
var CATALOG_FETCH_TIMEOUT_MS = 15e3;
var ID_RE = /^[a-z0-9][a-z0-9-]*$/;
var SHA256_RE = /^[a-fA-F0-9]{64}$/;
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateLocalizedText(value, field) {
  if (!isPlainObject(value)) return null;
  if (typeof value.en !== "string" || value.en.trim().length === 0) return null;
  const result = {};
  for (const [lang, text] of Object.entries(value)) {
    if (typeof text !== "string") {
      return null;
    }
    result[lang] = text;
  }
  void field;
  return result;
}
function validateStringArray(value) {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    return null;
  }
  return [...value];
}
function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
function validatePluginEntry(raw) {
  if (!isPlainObject(raw)) {
    return { entry: null, reason: "entry is not an object" };
  }
  if (typeof raw.id !== "string" || !ID_RE.test(raw.id)) {
    return { entry: null, reason: `invalid id "${String(raw.id)}"` };
  }
  if (typeof raw.version !== "string" || !isValidSemver(raw.version)) {
    return { entry: null, reason: `invalid version "${String(raw.version)}"` };
  }
  if (typeof raw.apiVersion !== "number" || !Number.isInteger(raw.apiVersion) || raw.apiVersion < 1) {
    return { entry: null, reason: `invalid apiVersion "${String(raw.apiVersion)}"` };
  }
  const name = validateLocalizedText(raw.name, "name");
  if (!name) {
    return { entry: null, reason: "invalid name" };
  }
  const description = validateLocalizedText(raw.description, "description");
  if (!description) {
    return { entry: null, reason: "invalid description" };
  }
  if (typeof raw.size !== "number" || !Number.isInteger(raw.size) || raw.size <= 0) {
    return { entry: null, reason: `invalid size "${String(raw.size)}"` };
  }
  if (typeof raw.sha256 !== "string" || !SHA256_RE.test(raw.sha256)) {
    return { entry: null, reason: "invalid sha256" };
  }
  if (!isHttpUrl(raw.url)) {
    return { entry: null, reason: "invalid url" };
  }
  const entry = {
    id: raw.id,
    version: raw.version,
    apiVersion: raw.apiVersion,
    name,
    description,
    size: raw.size,
    sha256: raw.sha256.toLowerCase(),
    url: raw.url
  };
  if (raw.author !== void 0) {
    if (typeof raw.author !== "string") {
      return { entry: null, reason: "invalid author" };
    }
    entry.author = raw.author;
  }
  if (raw.intents !== void 0) {
    const intents = validateStringArray(raw.intents);
    if (!intents) return { entry: null, reason: "invalid intents" };
    entry.intents = intents;
  }
  if (raw.permissions !== void 0) {
    const permissions = validateStringArray(raw.permissions);
    if (!permissions) return { entry: null, reason: "invalid permissions" };
    entry.permissions = permissions;
  }
  if (raw.dependencies !== void 0) {
    if (!isPlainObject(raw.dependencies)) {
      return { entry: null, reason: "invalid dependencies" };
    }
    const deps = {};
    for (const [depId, range] of Object.entries(raw.dependencies)) {
      if (!ID_RE.test(depId) || typeof range !== "string" || range.trim().length === 0) {
        return { entry: null, reason: `invalid dependency "${depId}"` };
      }
      deps[depId] = range.trim();
    }
    entry.dependencies = deps;
  }
  return { entry };
}
function validateCatalog(raw, onWarning) {
  if (!isPlainObject(raw)) {
    throw new Error("Store index must be a JSON object");
  }
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported store schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (typeof raw.generatedAt !== "string" || raw.generatedAt.trim().length === 0) {
    throw new Error('Store index missing "generatedAt"');
  }
  if (!Array.isArray(raw.plugins)) {
    throw new Error('Store index "plugins" must be an array');
  }
  const seenIds = /* @__PURE__ */ new Set();
  const plugins = [];
  for (let i2 = 0; i2 < raw.plugins.length; i2 += 1) {
    const item = raw.plugins[i2];
    const { entry, reason } = validatePluginEntry(item);
    if (!entry) {
      onWarning?.(`Skipping invalid store entry at index ${i2}: ${reason ?? "unknown error"}`);
      continue;
    }
    if (seenIds.has(entry.id)) {
      onWarning?.(`Skipping duplicate store entry "${entry.id}"`);
      continue;
    }
    seenIds.add(entry.id);
    plugins.push(entry);
  }
  return {
    schemaVersion: 1,
    generatedAt: raw.generatedAt,
    plugins
  };
}
function loadCachedCatalog(dataDir, onWarning) {
  const filePath = path2.join(dataDir, STORE_CACHE_FILE);
  try {
    const rawText = fs2.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(rawText);
    return validateCatalog(parsed, onWarning);
  } catch {
    return null;
  }
}
function saveCachedCatalog(dataDir, catalog) {
  fs2.mkdirSync(dataDir, { recursive: true });
  const filePath = path2.join(dataDir, STORE_CACHE_FILE);
  fs2.writeFileSync(filePath, `${JSON.stringify(catalog, null, 2)}
`, "utf8");
}
function findAvailableUpdates(catalog, installed, currentApiVersion = API_VERSION) {
  if (!catalog) return {};
  const installedById = new Map(installed.map((p) => [p.id, p]));
  const updates = {};
  for (const entry of catalog.plugins) {
    if (entry.apiVersion !== currentApiVersion) continue;
    const local = installedById.get(entry.id);
    if (!local || local.invalidManifest || !local.version) continue;
    if (isNewerVersion(entry.version, local.version)) {
      updates[entry.id] = entry.version;
    }
  }
  return updates;
}
var StoreCatalogClient = class {
  dataDir;
  fetchFn;
  timeoutMs;
  onLog;
  memoryCache = null;
  constructor(options) {
    this.dataDir = options.dataDir;
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? CATALOG_FETCH_TIMEOUT_MS;
    this.onLog = options.onLog;
    this.memoryCache = loadCachedCatalog(this.dataDir, (msg) => this.onLog?.("warn", msg));
  }
  getCached() {
    if (!this.memoryCache) {
      this.memoryCache = loadCachedCatalog(this.dataDir, (msg) => this.onLog?.("warn", msg));
    }
    return this.memoryCache;
  }
  async fetch(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchFn(url, {
        signal: controller.signal,
        headers: { Accept: "application/json" }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      }
      const raw = await response.json();
      const catalog = validateCatalog(raw, (msg) => this.onLog?.("warn", msg));
      this.memoryCache = catalog;
      try {
        saveCachedCatalog(this.dataDir, catalog);
      } catch (err2) {
        const msg = err2 instanceof Error ? err2.message : String(err2);
        this.onLog?.("warn", `Failed to write store cache: ${msg}`);
      }
      return { catalog, fromCache: false };
    } catch (err2) {
      const message = err2 instanceof Error && err2.name === "AbortError" ? "Request timed out" : err2 instanceof Error ? err2.message : String(err2);
      this.onLog?.("warn", `Failed to fetch store catalog from ${url}: ${message}`);
      const cached = this.getCached();
      return {
        catalog: cached,
        fromCache: cached !== null,
        error: message
      };
    } finally {
      clearTimeout(timer);
    }
  }
};

// ../../packages/store/src/config-editor.ts
import fs3 from "node:fs";
import path3 from "node:path";
import { Document, isMap, parseDocument } from "yaml";
var CONFIG_FILE = "config.yml";
function parseExistingConfig(filePath, raw) {
  if (raw.trim() === "") {
    return null;
  }
  const parsed = parseDocument(raw);
  if (parsed.errors.length > 0) {
    throw new Error(`Invalid YAML in ${filePath}: ${parsed.errors[0].message}`);
  }
  if (parsed.contents === null) {
    return null;
  }
  if (!isMap(parsed.contents)) {
    throw new Error(`Invalid config in ${filePath}: expected a mapping at root`);
  }
  return parsed;
}
function writeFileAtomic(filePath, content) {
  const dir = path3.dirname(filePath);
  const tmpPath = path3.join(
    dir,
    `.${path3.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`
  );
  try {
    fs3.writeFileSync(tmpPath, content, "utf8");
    fs3.renameSync(tmpPath, filePath);
  } catch (err2) {
    try {
      fs3.rmSync(tmpPath, { force: true });
    } catch {
    }
    throw err2;
  }
}
function setPluginEnabledInConfig(dataDir, pluginId, enabled) {
  fs3.mkdirSync(dataDir, { recursive: true });
  const filePath = path3.join(dataDir, CONFIG_FILE);
  let raw = "";
  try {
    raw = fs3.readFileSync(filePath, "utf8");
  } catch (err2) {
    if (err2.code !== "ENOENT") {
      throw err2;
    }
  }
  const doc = parseExistingConfig(filePath, raw) ?? new Document({});
  doc.setIn(["plugins", pluginId, "enabled"], enabled);
  writeFileAtomic(filePath, doc.toString());
}
function setPluginConfigInConfig(dataDir, pluginId, values) {
  fs3.mkdirSync(dataDir, { recursive: true });
  const filePath = path3.join(dataDir, CONFIG_FILE);
  let raw = "";
  try {
    raw = fs3.readFileSync(filePath, "utf8");
  } catch (err2) {
    if (err2.code !== "ENOENT") {
      throw err2;
    }
  }
  const doc = parseExistingConfig(filePath, raw) ?? new Document({});
  for (const [key, value] of Object.entries(values)) {
    if (value === null) {
      doc.deleteIn(["plugins", pluginId, "config", key]);
    } else {
      doc.setIn(["plugins", pluginId, "config", key], value);
    }
  }
  writeFileAtomic(filePath, doc.toString());
}
function removePluginFromConfig(dataDir, pluginId) {
  const filePath = path3.join(dataDir, CONFIG_FILE);
  let raw = "";
  try {
    raw = fs3.readFileSync(filePath, "utf8");
  } catch (err2) {
    if (err2.code === "ENOENT") {
      return;
    }
    throw err2;
  }
  const parsed = parseExistingConfig(filePath, raw);
  if (!parsed) {
    return;
  }
  if (parsed.hasIn(["plugins", pluginId])) {
    parsed.deleteIn(["plugins", pluginId]);
    writeFileAtomic(filePath, parsed.toString());
  }
}

// ../../packages/store/src/errors.ts
var StoreError = class extends Error {
  code;
  dependents;
  constructor(code, message, options) {
    super(message, options?.cause ? { cause: options.cause } : void 0);
    this.name = "StoreError";
    this.code = code;
    this.dependents = options?.dependents;
  }
};

// ../../packages/store/src/installer.ts
import crypto from "node:crypto";
import fs11 from "node:fs";
import path13 from "node:path";

// ../../packages/core/src/index.ts
import path10 from "node:path";

// ../../packages/core/src/channel.ts
function getParentPort() {
  return process.parentPort;
}
function isHostMessage(value) {
  if (typeof value !== "object" || value === null) return false;
  const type = value.type;
  return type === "start" || type === "stop" || type === "shutdown" || type === "invite";
}
function createChannel() {
  const parentPort = getParentPort();
  if (parentPort) {
    return {
      isStandalone: false,
      send(message) {
        parentPort.postMessage(message);
      },
      onMessage(handler) {
        const listener = (event) => {
          if (isHostMessage(event?.data)) {
            handler(event.data);
          }
        };
        parentPort.on("message", listener);
        return () => {
          if (parentPort.off) {
            parentPort.off("message", listener);
          } else {
            parentPort.removeListener?.("message", listener);
          }
        };
      },
      onDisconnect(handler) {
        process.on("disconnect", handler);
        return () => {
          process.off("disconnect", handler);
        };
      }
    };
  }
  if (typeof process.send === "function") {
    const sendFn = process.send.bind(process);
    return {
      isStandalone: false,
      send(message) {
        if (process.connected) {
          sendFn(message);
        }
      },
      onMessage(handler) {
        const listener = (raw) => {
          if (isHostMessage(raw)) {
            handler(raw);
          }
        };
        process.on("message", listener);
        return () => {
          process.off("message", listener);
        };
      },
      onDisconnect(handler) {
        process.on("disconnect", handler);
        return () => {
          process.off("disconnect", handler);
        };
      }
    };
  }
  return {
    isStandalone: true,
    // No host to talk to: the bot logs what matters itself (see bot.ts).
    send() {
    },
    onMessage() {
      return () => {
      };
    },
    onDisconnect() {
      return () => {
      };
    }
  };
}

// ../../packages/core/src/config.ts
import fs4 from "node:fs";
import path4 from "node:path";
import { parse } from "yaml";
function isPlainObject2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function loadConfig(dataDir, onWarn) {
  const filePath = path4.join(dataDir, "config.yml");
  let raw;
  try {
    raw = fs4.readFileSync(filePath, "utf8");
  } catch (err2) {
    if (err2.code === "ENOENT") {
      return { plugins: {} };
    }
    const detail = err2 instanceof Error ? err2.message : String(err2);
    const message = `Failed to read ${filePath}: ${detail}`;
    onWarn?.(message);
    return { plugins: {}, invalid: message };
  }
  let parsed;
  try {
    parsed = parse(raw);
  } catch (err2) {
    const detail = err2 instanceof Error ? err2.message : String(err2);
    const message = `Invalid YAML in ${filePath}: ${detail}`;
    onWarn?.(message);
    return { plugins: {}, invalid: message };
  }
  if (parsed === null || parsed === void 0) {
    return { plugins: {} };
  }
  if (!isPlainObject2(parsed)) {
    const message = `Invalid config in ${filePath}: expected an object at root`;
    onWarn?.(message);
    return { plugins: {}, invalid: message };
  }
  const pluginsRaw = parsed.plugins;
  if (pluginsRaw === void 0 || pluginsRaw === null) {
    return { plugins: {} };
  }
  if (!isPlainObject2(pluginsRaw)) {
    const message = `Invalid config in ${filePath}: "plugins" must be a mapping`;
    onWarn?.(message);
    return { plugins: {}, invalid: message };
  }
  const plugins = {};
  for (const [id, entry] of Object.entries(pluginsRaw)) {
    if (entry === void 0 || entry === null) {
      plugins[id] = {};
      continue;
    }
    if (!isPlainObject2(entry)) {
      onWarn?.(`Invalid config for plugin "${id}" in ${filePath}: expected an object`);
      continue;
    }
    const resolved = {};
    if (typeof entry.enabled === "boolean") {
      resolved.enabled = entry.enabled;
    }
    if (isPlainObject2(entry.config)) {
      resolved.config = entry.config;
    }
    plugins[id] = resolved;
  }
  return { plugins };
}
function getPluginConfig(appConfig, id) {
  const entry = appConfig.plugins[id];
  return {
    enabled: entry?.enabled ?? true,
    config: entry?.config ?? {}
  };
}

// ../../packages/core/src/loader.ts
import fs5 from "node:fs";
import path6 from "node:path";
import { pathToFileURL } from "node:url";

// ../../packages/core/src/manifest.ts
import path5 from "node:path";
import {
  API_VERSION as API_VERSION2
} from "@moddiscordbot/sdk";
var ID_RE2 = /^[a-z0-9][a-z0-9-]*$/;
var SEMVER_RE2 = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
var CONFIG_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
var CONFIG_FIELD_TYPES = /* @__PURE__ */ new Set([
  "string",
  "text",
  "number",
  "boolean",
  "select"
]);
function isPlainObject3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateLocalizedText2(value, field) {
  if (!isPlainObject3(value)) {
    throw new Error(`Manifest field "${field}" must be an object`);
  }
  if (typeof value.en !== "string" || value.en.trim().length === 0) {
    throw new Error(`Manifest field "${field}.en" must be a non-empty string`);
  }
  const result = {};
  for (const [lang, text] of Object.entries(value)) {
    if (typeof text !== "string") {
      throw new Error(`Manifest field "${field}.${lang}" must be a string`);
    }
    result[lang] = text;
  }
  return result;
}
function validateStringArray2(value, field) {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw new Error(`Manifest field "${field}" must be an array of strings`);
  }
  return [...value];
}
function validateMain(value) {
  if (value === void 0) {
    return "index.js";
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error('Manifest field "main" must be a non-empty string');
  }
  if (path5.isAbsolute(value) || value.startsWith("/") || value.startsWith("\\")) {
    throw new Error('Manifest field "main" must be a relative path');
  }
  const segments = value.split(/[/\\]/);
  if (segments.includes("..")) {
    throw new Error('Manifest field "main" must stay inside the plugin folder');
  }
  const dummyRoot = path5.resolve("plugin-root");
  const resolved = path5.resolve(dummyRoot, value);
  const rel = path5.relative(dummyRoot, resolved);
  if (rel === "" || rel.startsWith("..") || path5.isAbsolute(rel)) {
    throw new Error('Manifest field "main" must stay inside the plugin folder');
  }
  return value;
}
function validateConfigSchema(value) {
  if (!Array.isArray(value)) {
    throw new Error('Manifest field "configSchema" must be an array');
  }
  const seenKeys = /* @__PURE__ */ new Set();
  const fields = [];
  for (let i2 = 0; i2 < value.length; i2++) {
    const prefix = `configSchema[${i2}]`;
    const rawEntry = value[i2];
    if (!isPlainObject3(rawEntry)) {
      throw new Error(`Manifest field "${prefix}" must be an object`);
    }
    if (typeof rawEntry.key !== "string" || !CONFIG_KEY_RE.test(rawEntry.key)) {
      throw new Error(
        `Manifest field "${prefix}.key" must match /^[A-Za-z_][A-Za-z0-9_]*$/`
      );
    }
    if (seenKeys.has(rawEntry.key)) {
      throw new Error(`Manifest field "${prefix}.key" ("${rawEntry.key}") is duplicated`);
    }
    seenKeys.add(rawEntry.key);
    if (typeof rawEntry.type !== "string" || !CONFIG_FIELD_TYPES.has(rawEntry.type)) {
      throw new Error(
        `Manifest field "${prefix}.type" must be one of: string, text, number, boolean, select`
      );
    }
    const type = rawEntry.type;
    const label = validateLocalizedText2(rawEntry.label, `${prefix}.label`);
    const field = {
      key: rawEntry.key,
      type,
      label
    };
    if (rawEntry.description !== void 0) {
      field.description = validateLocalizedText2(rawEntry.description, `${prefix}.description`);
    }
    if (rawEntry.placeholder !== void 0) {
      if (type !== "string" && type !== "text" && type !== "number") {
        throw new Error(
          `Manifest field "${prefix}.placeholder" is only allowed for string, text, or number fields`
        );
      }
      field.placeholder = validateLocalizedText2(rawEntry.placeholder, `${prefix}.placeholder`);
    }
    if (rawEntry.required !== void 0) {
      if (type === "boolean") {
        throw new Error(`Manifest field "${prefix}.required" is not allowed for boolean fields`);
      }
      if (typeof rawEntry.required !== "boolean") {
        throw new Error(`Manifest field "${prefix}.required" must be a boolean`);
      }
      field.required = rawEntry.required;
    }
    if (rawEntry.min !== void 0) {
      if (type !== "number") {
        throw new Error(`Manifest field "${prefix}.min" is only allowed for number fields`);
      }
      if (typeof rawEntry.min !== "number" || !Number.isFinite(rawEntry.min)) {
        throw new Error(`Manifest field "${prefix}.min" must be a finite number`);
      }
      field.min = rawEntry.min;
    }
    if (rawEntry.max !== void 0) {
      if (type !== "number") {
        throw new Error(`Manifest field "${prefix}.max" is only allowed for number fields`);
      }
      if (typeof rawEntry.max !== "number" || !Number.isFinite(rawEntry.max)) {
        throw new Error(`Manifest field "${prefix}.max" must be a finite number`);
      }
      field.max = rawEntry.max;
    }
    if (field.min !== void 0 && field.max !== void 0 && field.min > field.max) {
      throw new Error(`Manifest field "${prefix}.min" must be less than or equal to "max"`);
    }
    if (rawEntry.integer !== void 0) {
      if (type !== "number") {
        throw new Error(`Manifest field "${prefix}.integer" is only allowed for number fields`);
      }
      if (typeof rawEntry.integer !== "boolean") {
        throw new Error(`Manifest field "${prefix}.integer" must be a boolean`);
      }
      field.integer = rawEntry.integer;
    }
    const optionValues = /* @__PURE__ */ new Set();
    if (type === "select") {
      if (!Array.isArray(rawEntry.options) || rawEntry.options.length === 0) {
        throw new Error(`Manifest field "${prefix}.options" must be a non-empty array`);
      }
      const options = [];
      for (let j = 0; j < rawEntry.options.length; j++) {
        const optPrefix = `${prefix}.options[${j}]`;
        const rawOpt = rawEntry.options[j];
        if (!isPlainObject3(rawOpt)) {
          throw new Error(`Manifest field "${optPrefix}" must be an object`);
        }
        if (typeof rawOpt.value !== "string" || rawOpt.value.length === 0) {
          throw new Error(`Manifest field "${optPrefix}.value" must be a non-empty string`);
        }
        if (optionValues.has(rawOpt.value)) {
          throw new Error(`Manifest field "${optPrefix}.value" ("${rawOpt.value}") is duplicated`);
        }
        optionValues.add(rawOpt.value);
        const optLabel = validateLocalizedText2(rawOpt.label, `${optPrefix}.label`);
        options.push({ value: rawOpt.value, label: optLabel });
      }
      field.options = options;
    } else if (rawEntry.options !== void 0) {
      throw new Error(`Manifest field "${prefix}.options" is only allowed for select fields`);
    }
    if (rawEntry.default !== void 0) {
      if (type === "string" || type === "text") {
        if (typeof rawEntry.default !== "string") {
          throw new Error(`Manifest field "${prefix}.default" must be a string`);
        }
        field.default = rawEntry.default;
      } else if (type === "number") {
        if (typeof rawEntry.default !== "number" || !Number.isFinite(rawEntry.default)) {
          throw new Error(`Manifest field "${prefix}.default" must be a finite number`);
        }
        if (field.integer && !Number.isInteger(rawEntry.default)) {
          throw new Error(`Manifest field "${prefix}.default" must be an integer`);
        }
        if (field.min !== void 0 && rawEntry.default < field.min) {
          throw new Error(`Manifest field "${prefix}.default" must be >= ${field.min}`);
        }
        if (field.max !== void 0 && rawEntry.default > field.max) {
          throw new Error(`Manifest field "${prefix}.default" must be <= ${field.max}`);
        }
        field.default = rawEntry.default;
      } else if (type === "boolean") {
        if (typeof rawEntry.default !== "boolean") {
          throw new Error(`Manifest field "${prefix}.default" must be a boolean`);
        }
        field.default = rawEntry.default;
      } else if (type === "select") {
        if (typeof rawEntry.default !== "string" || !optionValues.has(rawEntry.default)) {
          throw new Error(
            `Manifest field "${prefix}.default" must be one of the declared option values`
          );
        }
        field.default = rawEntry.default;
      }
    }
    fields.push(field);
  }
  return fields;
}
function validateManifest(raw, folderName) {
  if (!isPlainObject3(raw)) {
    throw new Error("Manifest must be a JSON object");
  }
  if (typeof raw.id !== "string" || !ID_RE2.test(raw.id)) {
    throw new Error('Manifest field "id" must match /^[a-z0-9][a-z0-9-]*$/');
  }
  if (raw.id !== folderName) {
    throw new Error(`Manifest "id" ("${raw.id}") must match folder name ("${folderName}")`);
  }
  if (typeof raw.version !== "string" || !SEMVER_RE2.test(raw.version)) {
    throw new Error('Manifest field "version" must be a valid x.y.z semver string');
  }
  if (raw.apiVersion !== API_VERSION2) {
    throw new Error(
      `Manifest field "apiVersion" must equal ${API_VERSION2} (got ${String(raw.apiVersion)})`
    );
  }
  const name = validateLocalizedText2(raw.name, "name");
  const description = validateLocalizedText2(raw.description, "description");
  const main2 = validateMain(raw.main);
  const manifest = {
    id: raw.id,
    version: raw.version,
    apiVersion: raw.apiVersion,
    main: main2,
    name,
    description
  };
  if (raw.author !== void 0) {
    if (typeof raw.author !== "string") {
      throw new Error('Manifest field "author" must be a string');
    }
    manifest.author = raw.author;
  }
  if (raw.intents !== void 0) {
    manifest.intents = validateStringArray2(raw.intents, "intents");
  }
  if (raw.permissions !== void 0) {
    manifest.permissions = validateStringArray2(raw.permissions, "permissions");
  }
  if (raw.dependencies !== void 0) {
    if (!isPlainObject3(raw.dependencies)) {
      throw new Error('Manifest field "dependencies" must be an object mapping id to version range');
    }
    const deps = {};
    for (const [depId, range] of Object.entries(raw.dependencies)) {
      if (typeof range !== "string") {
        throw new Error(`Manifest field "dependencies.${depId}" must be a string`);
      }
      deps[depId] = range;
    }
    manifest.dependencies = deps;
  }
  if (raw.configSchema !== void 0) {
    manifest.configSchema = validateConfigSchema(raw.configSchema);
  }
  if (raw.settingsNote !== void 0) {
    manifest.settingsNote = validateLocalizedText2(raw.settingsNote, "settingsNote");
  }
  return manifest;
}

// ../../packages/core/src/plugin-config.ts
function matchesFieldJsType(field, value) {
  switch (field.type) {
    case "string":
    case "text":
    case "select":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
  }
}
function applyConfigDefaults(schema, raw) {
  const result = { ...raw };
  if (!schema || schema.length === 0) {
    return result;
  }
  for (const field of schema) {
    const hasValue = Object.prototype.hasOwnProperty.call(raw, field.key);
    const rawValue = raw[field.key];
    if (hasValue && matchesFieldJsType(field, rawValue)) {
      result[field.key] = rawValue;
    } else if (field.default !== void 0) {
      result[field.key] = field.default;
    } else {
      delete result[field.key];
    }
  }
  return result;
}
function validateConfigValues(schema, values) {
  const errors = {};
  const byKey = new Map(schema.map((field) => [field.key, field]));
  for (const key of Object.keys(values)) {
    if (!byKey.has(key)) {
      errors[key] = "unknown";
    }
  }
  for (const field of schema) {
    const value = values[field.key];
    if (value === null || value === void 0) {
      if (field.required) {
        errors[field.key] = "required";
      }
      continue;
    }
    switch (field.type) {
      case "string":
      case "text": {
        if (typeof value !== "string") {
          errors[field.key] = "type";
        } else if (field.required && value.trim().length === 0) {
          errors[field.key] = "required";
        }
        break;
      }
      case "number": {
        if (typeof value !== "number" || !Number.isFinite(value)) {
          errors[field.key] = "type";
        } else if (field.integer && !Number.isInteger(value)) {
          errors[field.key] = "integer";
        } else if (field.min !== void 0 && value < field.min) {
          errors[field.key] = "min";
        } else if (field.max !== void 0 && value > field.max) {
          errors[field.key] = "max";
        }
        break;
      }
      case "boolean": {
        if (typeof value !== "boolean") {
          errors[field.key] = "type";
        }
        break;
      }
      case "select": {
        if (typeof value !== "string") {
          errors[field.key] = "type";
        } else if (value === "" && field.required) {
          errors[field.key] = "required";
        } else if (!(field.options ?? []).some((opt) => opt.value === value)) {
          errors[field.key] = "option";
        }
        break;
      }
    }
  }
  return errors;
}

// ../../packages/core/src/loader.ts
var FIBER_PENDING = 0;
var FIBER_ACTIVE = 2;
var SEMVER_RE3 = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
function parseSemver2(version) {
  const match = SEMVER_RE3.exec(version);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}
function compareSemver2(a, b) {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}
function satisfiesVersion(version, range) {
  const trimmed = range.trim();
  if (trimmed === "*") {
    return parseSemver2(version) !== null;
  }
  if (trimmed.startsWith("^")) {
    const v2 = parseSemver2(version);
    const base = parseSemver2(trimmed.slice(1));
    if (!v2 || !base) return false;
    if (compareSemver2(v2, base) < 0) return false;
    if (base[0] > 0) return v2[0] === base[0];
    if (base[1] > 0) return v2[0] === 0 && v2[1] === base[1];
    return v2[0] === 0 && v2[1] === 0 && v2[2] === base[2];
  }
  const v = parseSemver2(version);
  const exact = parseSemver2(trimmed);
  if (!v || !exact) return false;
  return compareSemver2(v, exact) === 0;
}
function isPluginDefinition(value) {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value;
  return typeof candidate.name === "string" && candidate.name.length > 0 && typeof candidate.apply === "function";
}
function formatError(err2) {
  if (err2 instanceof Error) return err2.message;
  return String(err2);
}
function mapFiberState(state) {
  if (state === FIBER_ACTIVE) return "active";
  if (state === FIBER_PENDING) return "pending";
  return "failed";
}
var PluginLoader = class {
  ctx;
  pluginsDir;
  appConfig;
  logger;
  safeModeOverride;
  records = /* @__PURE__ */ new Map();
  fibers = /* @__PURE__ */ new Map();
  loadOrder = [];
  constructor(ctx, pluginsDir, appConfig, logger, options) {
    this.ctx = ctx;
    this.pluginsDir = path6.resolve(pluginsDir);
    this.appConfig = appConfig;
    this.logger = logger;
    this.safeModeOverride = options?.safeMode;
  }
  isSafeMode() {
    return this.safeModeOverride ?? process.env.MODDISCORDBOT_SAFE_MODE === "1";
  }
  /**
   * Scan `pluginsDir`, validate manifests, filter disabled plugins, and
   * resolve dependencies in topological order.
   */
  scan() {
    this.records.clear();
    this.loadOrder = [];
    if (!fs5.existsSync(this.pluginsDir)) {
      return [];
    }
    const safeMode = this.isSafeMode();
    const candidates = /* @__PURE__ */ new Map();
    const entries = fs5.readdirSync(this.pluginsDir).sort();
    for (const entry of entries) {
      if (entry.startsWith(".")) {
        continue;
      }
      const pluginDir = path6.join(this.pluginsDir, entry);
      let stat;
      try {
        stat = fs5.statSync(pluginDir);
      } catch {
        continue;
      }
      if (!stat.isDirectory()) {
        continue;
      }
      const manifestPath = path6.join(pluginDir, "plugin.json");
      if (!fs5.existsSync(manifestPath)) {
        continue;
      }
      if (safeMode) {
        let id = entry;
        let version = "0.0.0";
        try {
          const rawText = fs5.readFileSync(manifestPath, "utf8");
          const rawJson = JSON.parse(rawText);
          const manifest2 = validateManifest(rawJson, entry);
          id = manifest2.id;
          version = manifest2.version;
        } catch {
        }
        this.records.set(id, {
          id,
          version,
          state: "disabled",
          error: "safe mode"
        });
        continue;
      }
      let manifest;
      try {
        const rawText = fs5.readFileSync(manifestPath, "utf8");
        const rawJson = JSON.parse(rawText);
        manifest = validateManifest(rawJson, entry);
      } catch (err2) {
        const message = formatError(err2);
        this.records.set(entry, {
          id: entry,
          version: "0.0.0",
          state: "failed",
          error: message
        });
        this.logger?.warn("loader", `Invalid plugin "${entry}": ${message}`);
        continue;
      }
      const { enabled, config } = getPluginConfig(this.appConfig, manifest.id);
      if (!enabled) {
        this.records.set(manifest.id, {
          id: manifest.id,
          version: manifest.version,
          state: "disabled"
        });
        continue;
      }
      const resolvedConfig = applyConfigDefaults(manifest.configSchema, config);
      candidates.set(manifest.id, { dir: pluginDir, manifest, config: resolvedConfig });
    }
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, plugin] of candidates) {
        const deps = plugin.manifest.dependencies;
        if (!deps) continue;
        for (const [depId, range] of Object.entries(deps)) {
          const dep = candidates.get(depId);
          if (!dep) {
            const error = `missing dependency: ${depId}`;
            this.records.set(id, {
              id,
              version: plugin.manifest.version,
              state: "failed",
              error
            });
            this.logger?.warn("loader", `Plugin "${id}" cannot load: ${error}`);
            candidates.delete(id);
            changed = true;
            break;
          }
          if (!satisfiesVersion(dep.manifest.version, range)) {
            const error = `incompatible dependency: ${depId} (requires ${range}, found ${dep.manifest.version})`;
            this.records.set(id, {
              id,
              version: plugin.manifest.version,
              state: "failed",
              error
            });
            this.logger?.warn("loader", `Plugin "${id}" cannot load: ${error}`);
            candidates.delete(id);
            changed = true;
            break;
          }
        }
      }
    }
    const inDegree = /* @__PURE__ */ new Map();
    const dependents = /* @__PURE__ */ new Map();
    for (const id of candidates.keys()) {
      inDegree.set(id, 0);
      dependents.set(id, []);
    }
    for (const [id, plugin] of candidates) {
      const deps = plugin.manifest.dependencies;
      if (!deps) continue;
      for (const depId of Object.keys(deps)) {
        inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
        dependents.get(depId)?.push(id);
      }
    }
    const queue = [];
    for (const [id, deg] of inDegree) {
      if (deg === 0) queue.push(id);
    }
    queue.sort();
    const ordered = [];
    while (queue.length > 0) {
      const id = queue.shift();
      const plugin = candidates.get(id);
      ordered.push(plugin);
      this.records.set(id, {
        id,
        version: plugin.manifest.version,
        state: "pending"
      });
      const nextList = dependents.get(id) ?? [];
      for (const nextId of nextList) {
        const nextDeg = (inDegree.get(nextId) ?? 0) - 1;
        inDegree.set(nextId, nextDeg);
        if (nextDeg === 0) {
          queue.push(nextId);
          queue.sort();
        }
      }
    }
    for (const [id, plugin] of candidates) {
      if (this.records.has(id)) continue;
      const error = "circular dependency";
      this.records.set(id, {
        id,
        version: plugin.manifest.version,
        state: "failed",
        error
      });
      this.logger?.warn("loader", `Plugin "${id}" cannot load: ${error}`);
    }
    this.loadOrder = ordered;
    return this.list();
  }
  /** Union of GatewayIntentBits names across manifests of plugins that will be loaded. */
  intents() {
    const result = /* @__PURE__ */ new Set();
    for (const plugin of this.loadOrder) {
      for (const intent of plugin.manifest.intents ?? []) {
        result.add(intent);
      }
    }
    return [...result];
  }
  /** Union of PermissionFlagsBits names across manifests of plugins that will be loaded. */
  permissions() {
    const result = /* @__PURE__ */ new Set();
    for (const plugin of this.loadOrder) {
      for (const perm of plugin.manifest.permissions ?? []) {
        result.add(perm);
      }
    }
    return [...result];
  }
  /** Import and activate every scanned plugin in topological order. */
  async loadAll() {
    for (const plugin of this.loadOrder) {
      const { id, version, main: main2 = "index.js", dependencies } = plugin.manifest;
      if (dependencies) {
        let failedDep = null;
        for (const depId of Object.keys(dependencies)) {
          if (this.records.get(depId)?.state !== "active") {
            failedDep = depId;
            break;
          }
        }
        if (failedDep !== null) {
          const error = `dependency failed: ${failedDep}`;
          this.records.set(id, { id, version, state: "failed", error });
          this.logger?.warn("loader", `Plugin "${id}" cannot load: ${error}`);
          continue;
        }
      }
      const entryPath = path6.join(plugin.dir, main2);
      let mod;
      try {
        mod = await import(pathToFileURL(entryPath).href);
      } catch (err2) {
        const message = formatError(err2);
        this.records.set(id, { id, version, state: "failed", error: message });
        this.logger?.error("loader", `Failed to import plugin "${id}": ${message}`);
        continue;
      }
      const def = mod.default;
      if (!isPluginDefinition(def)) {
        const message = 'Invalid plugin export: expected default export with "name" and "apply"';
        this.records.set(id, { id, version, state: "failed", error: message });
        this.logger?.error("loader", `Failed to load plugin "${id}": ${message}`);
        continue;
      }
      const fiber = this.ctx.use(def, plugin.config);
      this.fibers.set(id, fiber);
      try {
        await fiber;
        const state = mapFiberState(fiber.state);
        const info = { id, version, state };
        if (state === "failed") {
          info.error = "Plugin failed to activate";
        }
        this.records.set(id, info);
      } catch (err2) {
        const message = formatError(err2);
        this.records.set(id, { id, version, state: "failed", error: message });
        this.logger?.error("loader", `Plugin "${id}" failed to activate: ${message}`);
      }
    }
    return this.list();
  }
  /** Return the current PluginInfo list. */
  list() {
    const result = [];
    for (const [id, record] of this.records) {
      const fiber = this.fibers.get(id);
      if (fiber) {
        const liveState = mapFiberState(fiber.state);
        if (liveState !== record.state) {
          const updated = {
            id: record.id,
            version: record.version,
            state: liveState
          };
          if (liveState === "failed" && record.error) {
            updated.error = record.error;
          }
          this.records.set(id, updated);
          result.push({ ...updated });
          continue;
        }
      }
      result.push({ ...record });
    }
    return result;
  }
  /** Unload all loaded plugins in reverse order. */
  async unloadAll() {
    const entries = [...this.fibers.entries()].reverse();
    this.fibers.clear();
    for (const [id, fiber] of entries) {
      try {
        await fiber.dispose();
      } catch (err2) {
        this.logger?.error("loader", `Error unloading plugin "${id}": ${formatError(err2)}`);
      }
    }
  }
};

// ../../packages/core/src/logger.ts
import fs6 from "node:fs";
import path7 from "node:path";
import util from "node:util";
var MAX_LOG_BYTES = 5 * 1024 * 1024;
function rotateIfNeeded(logFile, backupFile) {
  let stat;
  try {
    stat = fs6.statSync(logFile);
  } catch {
    return;
  }
  if (stat.size > MAX_LOG_BYTES) {
    fs6.rmSync(backupFile, { force: true });
    fs6.renameSync(logFile, backupFile);
  }
}
function createLogger(logsDir, channel) {
  fs6.mkdirSync(logsDir, { recursive: true });
  const logFile = path7.join(logsDir, "bot.log");
  const backupFile = path7.join(logsDir, "bot.1.log");
  rotateIfNeeded(logFile, backupFile);
  const stream = fs6.createWriteStream(logFile, { flags: "a", encoding: "utf8" });
  const log2 = (level, scope, message) => {
    const line = `${(/* @__PURE__ */ new Date()).toISOString()} [${level}] ${scope}: ${message}`;
    stream.write(`${line}
`);
    process.stdout.write(`${line}
`);
    if (channel && !channel.isStandalone) {
      channel.send({ type: "log", level, scope, message });
    }
  };
  return {
    log: log2,
    debug(scope, message) {
      log2("debug", scope, message);
    },
    info(scope, message) {
      log2("info", scope, message);
    },
    warn(scope, message) {
      log2("warn", scope, message);
    },
    error(scope, message) {
      log2("error", scope, message);
    },
    close() {
      stream.end();
    }
  };
}
function attachCordisLogger(ctx, logger) {
  const dispose = ctx.logger.exporter({
    colors: false,
    export(record) {
      const message = util.format(...record.args);
      logger.log(record.type, record.name, message);
    }
  });
  return () => {
    dispose();
  };
}

// ../../packages/core/src/paths.ts
import fs7 from "node:fs";
import path8 from "node:path";
function resolvePaths(dataDir = process.env.MODDISCORDBOT_DATA) {
  if (!dataDir || dataDir.trim().length === 0) {
    throw new Error("MODDISCORDBOT_DATA environment variable is required");
  }
  const data = path8.resolve(dataDir);
  const plugins = path8.join(data, "plugins");
  const logs = path8.join(data, "logs");
  fs7.mkdirSync(data, { recursive: true });
  fs7.mkdirSync(plugins, { recursive: true });
  fs7.mkdirSync(logs, { recursive: true });
  return { data, plugins, logs };
}

// ../../packages/core/src/shared-modules.ts
import fs8 from "node:fs";
import { registerHooks } from "node:module";
import path9 from "node:path";
import { fileURLToPath } from "node:url";
var SHARED_EXACT = /* @__PURE__ */ new Set(["cordis", "discord.js", "@moddiscordbot/sdk"]);
var SHARED_PREFIXES = ["discord.js/", "@discordjs/"];
var CORE_URL = import.meta.url;
function isSharedSpecifier(specifier) {
  if (SHARED_EXACT.has(specifier)) return true;
  return SHARED_PREFIXES.some((prefix) => specifier.startsWith(prefix));
}
function normalizePath(p) {
  const resolved = path9.resolve(p);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}
function isWithinDir(filePath, dirPath) {
  const rel = path9.relative(normalizePath(dirPath), normalizePath(filePath));
  return rel === "" || !rel.startsWith("..") && !path9.isAbsolute(rel);
}
function isInsidePluginsDir(parentPath, pluginsDir) {
  if (isWithinDir(parentPath, pluginsDir)) {
    return true;
  }
  try {
    const realPluginsDir = fs8.realpathSync(pluginsDir);
    if (isWithinDir(parentPath, realPluginsDir)) {
      return true;
    }
  } catch {
  }
  try {
    const entries = fs8.readdirSync(pluginsDir);
    for (const entry of entries) {
      const full = path9.join(pluginsDir, entry);
      try {
        const real = fs8.realpathSync(full);
        if (isWithinDir(parentPath, real)) {
          return true;
        }
      } catch {
      }
    }
  } catch {
  }
  return false;
}
function installSharedModules(pluginsDir) {
  const resolvedPluginsDir = path9.resolve(pluginsDir);
  let discordJsUrl;
  return registerHooks({
    resolve(specifier, context, nextResolve) {
      if (!context.parentURL || !context.parentURL.startsWith("file:")) {
        return nextResolve(specifier, context);
      }
      if (!isSharedSpecifier(specifier)) {
        return nextResolve(specifier, context);
      }
      let parentPath;
      try {
        parentPath = fileURLToPath(context.parentURL);
      } catch {
        return nextResolve(specifier, context);
      }
      if (!isInsidePluginsDir(parentPath, resolvedPluginsDir)) {
        return nextResolve(specifier, context);
      }
      if (specifier.startsWith("@discordjs/")) {
        try {
          return nextResolve(specifier, { ...context, parentURL: CORE_URL });
        } catch {
          discordJsUrl ??= nextResolve("discord.js", { ...context, parentURL: CORE_URL }).url;
          return nextResolve(specifier, { ...context, parentURL: discordJsUrl });
        }
      }
      return nextResolve(specifier, { ...context, parentURL: CORE_URL });
    }
  });
}

// ../../packages/core/src/index.ts
var botEntry = path10.resolve(import.meta.dirname, "bot.ts");

// ../../packages/store/src/installer.ts
import { API_VERSION as API_VERSION3 } from "@moddiscordbot/sdk";

// ../../packages/store/src/plugins.ts
import fs9 from "node:fs";
import path11 from "node:path";
function listInstalledPlugins(dataDir, runtimePlugins) {
  const pluginsDir = path11.join(dataDir, "plugins");
  if (!fs9.existsSync(pluginsDir)) {
    return [];
  }
  const config = loadConfig(dataDir);
  const runtimeById = new Map(runtimePlugins.map((p) => [p.id, p]));
  const entries = fs9.readdirSync(pluginsDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue;
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) {
      continue;
    }
    const folderName = entry.name;
    const folderPath = path11.join(pluginsDir, folderName);
    try {
      if (!fs9.statSync(folderPath).isDirectory()) {
        continue;
      }
    } catch {
      continue;
    }
    const manifestPath = path11.join(folderPath, "plugin.json");
    const resolvedConfig = getPluginConfig(config, folderName);
    const runtime = runtimeById.get(folderName);
    try {
      const rawText = fs9.readFileSync(manifestPath, "utf8");
      const parsed = JSON.parse(rawText);
      const manifest = validateManifest(parsed, folderName);
      const pluginConfig = getPluginConfig(config, manifest.id);
      const enabled = config.invalid ? false : pluginConfig.enabled;
      const state = config.invalid ? "failed" : runtime?.state ?? (enabled ? "pending" : "disabled");
      const error = config.invalid ?? runtime?.error;
      results.push({
        id: manifest.id,
        version: manifest.version,
        name: manifest.name,
        description: manifest.description,
        author: manifest.author,
        intents: manifest.intents,
        permissions: manifest.permissions,
        dependencies: manifest.dependencies,
        enabled,
        state,
        error,
        configSchema: manifest.configSchema,
        settingsNote: manifest.settingsNote,
        config: config.invalid ? {} : pluginConfig.config
      });
    } catch (err2) {
      const reason = err2 instanceof Error ? err2.message : String(err2);
      results.push({
        id: folderName,
        version: runtime?.version ?? "",
        name: { en: folderName },
        description: { en: "" },
        enabled: config.invalid ? false : resolvedConfig.enabled,
        state: "failed",
        error: runtime?.error ?? reason,
        invalidManifest: true,
        config: config.invalid ? {} : resolvedConfig.config
      });
    }
  }
  results.sort((a, b) => a.id.localeCompare(b.id));
  return results;
}

// ../../packages/store/src/zip.ts
import fs10 from "node:fs";
import path12 from "node:path";

// ../../node_modules/.pnpm/fflate@0.8.4/node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a;
var Worker;
var isMarkedAsUntransferable;
try {
  _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
} catch (e) {
}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i2 = 1; i2 < a.length; ++i2) {
    if (a[i2] > m)
      m = a[i2];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "invalid extra field",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data",
  // determined by unknown compression method
  "comment too long"
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0, tbts = sl * 8;
  var noBuf = !buf, fst = st.i;
  var resize = noBuf || fst != 2;
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  if (!sl || final && !lm)
    return noBuf ? new u8(0) : buf.subarray(0, st.b || 0);
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, Math.min(t, s + buf.length - bt)), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i2 = 0; i2 < hcLen; ++i2) {
          clt[clim[i2]] = bits(dat, pos + i2 * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i2 = 0; i2 < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i2++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i2 - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i2++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (fst)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i2 = sym - 257, b = fleb[i2];
          add = bits(dat, pos, (1 << b) - 1) + fl[i2];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (fst)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final && (resize || bt < buf.length));
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i2 = 0; ; ) {
    var c = d[i2++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i2 + eb > d.length)
      return { s: r, r: slc(d, i2 - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i2++] & 63) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i2++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63);
  }
};
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i2 = 0; i2 < dat.length; i2 += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i2, i2 + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var dzs = function(d, u, c) {
  return u ? strFromU8(d) : c ? c(d) : strFromU8(d, true);
};
var rzd = function(e) {
  return new Date((e >> 25) + 1980, (e >> 21 & 15) - 1, e >> 16 & 31, e >> 11 & 31, e >> 5 & 63, (e & 31) << 1);
};
var zh = function(d, b, c) {
  var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = dzs(d.subarray(b + 46, b + 46 + fnl), b2(d, b + 8) & 2048, c), es = b + 46 + fnl;
  var _a2 = z64hs(d, es, efl, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), rzd(b4(d, b + 12)), sc, su, fn, es + efl + b2(d, b + 32), b4(d, b + 38), off];
};
var z64hs = function(d, b, l, sc, su, off) {
  var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
  var nf = nsc + nsu + noff;
  if (nf) {
    for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
      if (b2(d, b) == 1) {
        return [
          nsc ? b8(d, b + 4 + 8 * nsu) : sc,
          nsu ? b8(d, b + 4) : su,
          noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
          1
        ];
      }
    }
  }
  return [sc, su, off, 0];
};
function unzipSync(data, opts) {
  var files = /* @__PURE__ */ Object.create(null);
  var l = data.length;
  var e = l - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (e < 0 || l - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  var o = b4(data, e + 16);
  if (b4(data, e - 20) == 117853008) {
    var ze = b8(data, e - 12);
    if (b4(data, ze) == 101075792) {
      c = b4(data, ze + 32);
      o = b8(data, ze + 48);
    }
  }
  if (!c)
    return files;
  var fltr = opts && opts.filter;
  var fnd = opts && opts.filenameDecoder;
  for (var i2 = 0; i2 < c; ++i2) {
    var _a2 = zh(data, o, fnd), c_1 = _a2[0], mtm = _a2[1], sc = _a2[2], su = _a2[3], fn = _a2[4], no = _a2[5], ea = _a2[6], off = _a2[7], b = slzh(data, off);
    o = no;
    if (o > l || b + sc > l || c_1 == 8 && su > sc * 1032)
      err(13);
    if (!fltr || fltr({
      name: fn,
      compression: c_1,
      mtime: mtm,
      attrs: ea,
      size: sc,
      originalSize: su
    })) {
      if (!c_1)
        files[fn] = slc(data, b, b + sc);
      else if (c_1 == 8)
        files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_1);
    }
  }
  return files;
}

// ../../packages/store/src/zip.ts
var DEFAULT_MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
var DEFAULT_MAX_FILES = 2e3;
function validateZipEntryPath(entryName, resolvedDest) {
  if (!entryName || entryName.includes("\0")) {
    throw new StoreError("INVALID_PACKAGE", `Invalid archive path: "${entryName}"`);
  }
  if (entryName.startsWith("/") || entryName.startsWith("\\") || /^[a-zA-Z]:/.test(entryName) || path12.isAbsolute(entryName)) {
    throw new StoreError("INVALID_PACKAGE", `Archive contains absolute path: "${entryName}"`);
  }
  const normalized = entryName.replaceAll("\\", "/");
  const segments = normalized.split("/");
  if (segments.some((seg) => seg === "..")) {
    throw new StoreError("INVALID_PACKAGE", `Archive contains path traversal: "${entryName}"`);
  }
  if (normalized.endsWith("/")) {
    return null;
  }
  const cleanSegments = segments.filter((seg) => seg.length > 0 && seg !== ".");
  if (cleanSegments.length === 0) {
    return null;
  }
  const targetPath = path12.resolve(resolvedDest, ...cleanSegments);
  const rel = path12.relative(resolvedDest, targetPath);
  if (rel === "" || rel.startsWith("..") || path12.isAbsolute(rel)) {
    throw new StoreError("INVALID_PACKAGE", `Archive entry escapes destination: "${entryName}"`);
  }
  return targetPath;
}
function extractZipSafe(zipBytes, destDir, limits) {
  const maxBytes = limits?.maxUnpackedBytes ?? DEFAULT_MAX_UNPACKED_BYTES;
  const maxFiles = limits?.maxFiles ?? DEFAULT_MAX_FILES;
  const resolvedDest = path12.resolve(destDir);
  let declaredFiles = 0;
  let declaredBytes = 0;
  let filterError = null;
  let entries;
  try {
    entries = unzipSync(zipBytes, {
      filter(file) {
        if (filterError) return false;
        try {
          const target = validateZipEntryPath(file.name, resolvedDest);
          if (target === null) {
            return false;
          }
          declaredFiles += 1;
          if (declaredFiles > maxFiles) {
            throw new StoreError(
              "INVALID_PACKAGE",
              `Archive exceeds maximum file count (${maxFiles})`
            );
          }
          declaredBytes += file.originalSize;
          if (declaredBytes > maxBytes) {
            throw new StoreError(
              "INVALID_PACKAGE",
              `Archive exceeds maximum unpacked size (${maxBytes} bytes)`
            );
          }
          return true;
        } catch (err2) {
          filterError = err2 instanceof StoreError ? err2 : new StoreError("INVALID_PACKAGE", err2 instanceof Error ? err2.message : String(err2));
          return false;
        }
      }
    });
  } catch (err2) {
    if (filterError) throw filterError;
    throw new StoreError(
      "INVALID_PACKAGE",
      `Failed to unpack archive: ${err2 instanceof Error ? err2.message : String(err2)}`,
      { cause: err2 }
    );
  }
  if (filterError) {
    throw filterError;
  }
  let actualFiles = 0;
  let actualBytes = 0;
  const filesToWrite = [];
  for (const [entryName, content] of Object.entries(entries)) {
    const targetPath = validateZipEntryPath(entryName, resolvedDest);
    if (targetPath === null) continue;
    actualFiles += 1;
    if (actualFiles > maxFiles) {
      throw new StoreError("INVALID_PACKAGE", `Archive exceeds maximum file count (${maxFiles})`);
    }
    actualBytes += content.byteLength;
    if (actualBytes > maxBytes) {
      throw new StoreError(
        "INVALID_PACKAGE",
        `Archive exceeds maximum unpacked size (${maxBytes} bytes)`
      );
    }
    filesToWrite.push({ targetPath, content });
  }
  try {
    fs10.mkdirSync(resolvedDest, { recursive: true });
    for (const { targetPath, content } of filesToWrite) {
      fs10.mkdirSync(path12.dirname(targetPath), { recursive: true });
      fs10.writeFileSync(targetPath, content);
    }
  } catch (err2) {
    throw new StoreError(
      "DISK",
      `Failed to write extracted files: ${err2 instanceof Error ? err2.message : String(err2)}`,
      { cause: err2 }
    );
  }
}

// ../../packages/store/src/installer.ts
var DOWNLOAD_TIMEOUT_MS = 6e4;
function resolveInstallPlan(targetId, catalog, installed, currentApiVersion = API_VERSION3) {
  const byId = new Map(catalog.plugins.map((p) => [p.id, p]));
  const plan = [];
  const planned = /* @__PURE__ */ new Set();
  const visiting = /* @__PURE__ */ new Set();
  function visit(id, requiredRange) {
    const entry = byId.get(id);
    if (!entry) {
      if (requiredRange) {
        throw new StoreError("DEPENDENCY", `Missing dependency "${id}" (${requiredRange}) in store`);
      }
      throw new StoreError("NOT_FOUND", `Plugin "${id}" was not found in store`);
    }
    if (requiredRange && !satisfiesRange(entry.version, requiredRange)) {
      throw new StoreError(
        "DEPENDENCY",
        `Dependency "${id}" requires ${requiredRange}, but store has ${entry.version}`
      );
    }
    if (entry.apiVersion !== currentApiVersion) {
      throw new StoreError(
        "API_INCOMPATIBLE",
        `Plugin "${id}" requires a newer version of ModDiscordBot (API v${entry.apiVersion})`
      );
    }
    if (planned.has(id)) return;
    if (visiting.has(id)) {
      throw new StoreError("CYCLE", `Circular dependency detected involving "${id}"`);
    }
    visiting.add(id);
    const deps = entry.dependencies ?? {};
    for (const [depId, depRange] of Object.entries(deps)) {
      const localDep = installed.get(depId);
      const localSatisfies = localDep !== void 0 && !localDep.invalidManifest && satisfiesRange(localDep.version, depRange);
      if (!localSatisfies) {
        visit(depId, depRange);
      }
    }
    visiting.delete(id);
    planned.add(id);
    plan.push(entry);
  }
  visit(targetId);
  return plan;
}
function findDependents(pluginId, installed) {
  const dependents = [];
  for (const plugin of installed) {
    if (plugin.id === pluginId) continue;
    if (plugin.dependencies && pluginId in plugin.dependencies) {
      dependents.push(plugin.id);
    }
  }
  dependents.sort();
  return dependents;
}
async function downloadWithProgress(fetchFn, url, expectedSize, onChunk) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    const response = await fetchFn(url, { signal: controller.signal });
    if (!response.ok) {
      throw new StoreError("NETWORK", `Download failed: HTTP ${response.status}`);
    }
    const headerLen = Number(response.headers.get("content-length") ?? "0");
    const totalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : expectedSize;
    if (response.body && typeof response.body.getReader === "function") {
      const reader = response.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          onChunk(received, totalBytes);
        }
      }
      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return combined;
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    onChunk(buffer.byteLength, totalBytes);
    return buffer;
  } catch (err2) {
    if (err2 instanceof StoreError) throw err2;
    const message = err2 instanceof Error && err2.name === "AbortError" ? "Download timed out" : err2 instanceof Error ? err2.message : String(err2);
    throw new StoreError("NETWORK", message, { cause: err2 });
  } finally {
    clearTimeout(timer);
  }
}
var PluginInstaller = class {
  dataDir;
  fetchFn;
  apiVersion;
  zipLimits;
  onChanged;
  queue = Promise.resolve();
  constructor(options) {
    this.dataDir = options.dataDir;
    this.fetchFn = options.fetchFn;
    this.apiVersion = options.apiVersion ?? API_VERSION3;
    this.zipLimits = options.zipLimits;
    this.onChanged = options.onChanged;
  }
  enqueue(task) {
    const next = this.queue.then(task, task);
    this.queue = next.then(
      () => void 0,
      () => void 0
    );
    return next;
  }
  install(targetId, catalog, onProgress) {
    return this.enqueue(async () => {
      const currentInstalled = listInstalledPlugins(this.dataDir, []);
      const installedMap = new Map(
        currentInstalled.map((p) => [p.id, { version: p.version, invalidManifest: p.invalidManifest }])
      );
      const plan = resolveInstallPlan(targetId, catalog, installedMap, this.apiVersion);
      const pluginsRoot = path13.join(this.dataDir, "plugins");
      const stagingRoot = path13.join(pluginsRoot, ".staging");
      const installedIds = [];
      for (let i2 = 0; i2 < plan.length; i2 += 1) {
        const entry = plan[i2];
        const emit = (phase, receivedBytes, totalBytes) => {
          onProgress?.({
            targetId,
            pluginId: entry.id,
            phase,
            receivedBytes,
            totalBytes,
            stepIndex: i2,
            totalSteps: plan.length
          });
        };
        emit("downloading", 0, entry.size);
        const bytes = await downloadWithProgress(this.fetchFn, entry.url, entry.size, (r, t) => {
          emit("downloading", r, t);
        });
        emit("verifying", bytes.byteLength, entry.size);
        if (bytes.byteLength !== entry.size) {
          throw new StoreError(
            "CHECKSUM",
            `Size mismatch for "${entry.id}": expected ${entry.size} bytes, got ${bytes.byteLength}`
          );
        }
        const actualHash = crypto.createHash("sha256").update(bytes).digest("hex");
        if (actualHash !== entry.sha256.toLowerCase()) {
          throw new StoreError(
            "CHECKSUM",
            `Checksum mismatch for "${entry.id}"`
          );
        }
        const stagingDir = path13.join(stagingRoot, entry.id);
        const backupDir = path13.join(stagingRoot, `${entry.id}.old`);
        const targetDir = path13.join(pluginsRoot, entry.id);
        try {
          fs11.rmSync(stagingDir, { recursive: true, force: true });
          fs11.mkdirSync(stagingDir, { recursive: true });
        } catch (err2) {
          throw new StoreError(
            "DISK",
            `Failed to prepare staging directory: ${err2 instanceof Error ? err2.message : String(err2)}`,
            { cause: err2 }
          );
        }
        emit("extracting", bytes.byteLength, entry.size);
        try {
          extractZipSafe(bytes, stagingDir, this.zipLimits);
        } catch (err2) {
          fs11.rmSync(stagingDir, { recursive: true, force: true });
          throw err2;
        }
        try {
          const manifestPath = path13.join(stagingDir, "plugin.json");
          const rawText = fs11.readFileSync(manifestPath, "utf8");
          const parsed = JSON.parse(rawText);
          const manifest = validateManifest(parsed, entry.id);
          if (manifest.id !== entry.id || manifest.version !== entry.version) {
            throw new Error(
              `Manifest mismatch: expected ${entry.id}@${entry.version}, got ${manifest.id}@${manifest.version}`
            );
          }
        } catch (err2) {
          fs11.rmSync(stagingDir, { recursive: true, force: true });
          throw new StoreError(
            "INVALID_PACKAGE",
            `Invalid plugin package for "${entry.id}": ${err2 instanceof Error ? err2.message : String(err2)}`,
            { cause: err2 }
          );
        }
        emit("installing", bytes.byteLength, entry.size);
        let movedOldToBackup = false;
        try {
          fs11.rmSync(backupDir, { recursive: true, force: true });
          if (fs11.existsSync(targetDir)) {
            fs11.renameSync(targetDir, backupDir);
            movedOldToBackup = true;
          }
          fs11.renameSync(stagingDir, targetDir);
        } catch (err2) {
          if (movedOldToBackup && !fs11.existsSync(targetDir) && fs11.existsSync(backupDir)) {
            try {
              fs11.renameSync(backupDir, targetDir);
            } catch {
            }
          }
          fs11.rmSync(stagingDir, { recursive: true, force: true });
          throw new StoreError(
            "DISK",
            `Failed to install "${entry.id}": ${err2 instanceof Error ? err2.message : String(err2)}`,
            { cause: err2 }
          );
        }
        if (movedOldToBackup) {
          fs11.rmSync(backupDir, { recursive: true, force: true });
        }
        try {
          setPluginEnabledInConfig(this.dataDir, entry.id, true);
        } catch (err2) {
          throw new StoreError(
            "DISK",
            `Failed to update config.yml: ${err2 instanceof Error ? err2.message : String(err2)}`,
            { cause: err2 }
          );
        }
        installedIds.push(entry.id);
      }
      this.cleanupEmptyStaging(stagingRoot);
      this.onChanged?.({ type: "install", pluginIds: installedIds });
      return { installed: installedIds };
    });
  }
  remove(pluginId) {
    return this.enqueue(async () => {
      const currentInstalled = listInstalledPlugins(this.dataDir, []);
      const dependents = findDependents(pluginId, currentInstalled);
      if (dependents.length > 0) {
        throw new StoreError(
          "IN_USE",
          `Cannot remove "${pluginId}" because it is required by: ${dependents.join(", ")}`,
          { dependents }
        );
      }
      const targetDir = path13.join(this.dataDir, "plugins", pluginId);
      try {
        fs11.rmSync(targetDir, { recursive: true, force: true });
        removePluginFromConfig(this.dataDir, pluginId);
      } catch (err2) {
        throw new StoreError(
          "DISK",
          `Failed to remove "${pluginId}": ${err2 instanceof Error ? err2.message : String(err2)}`,
          { cause: err2 }
        );
      }
      this.onChanged?.({ type: "remove", pluginIds: [pluginId] });
    });
  }
  cleanupEmptyStaging(stagingRoot) {
    try {
      if (fs11.existsSync(stagingRoot) && fs11.readdirSync(stagingRoot).length === 0) {
        fs11.rmdirSync(stagingRoot);
      }
    } catch {
    }
  }
};

// ../../packages/store/src/store-url.ts
var DEFAULT_STORE_URL = "https://raw.githubusercontent.com/ddd000987/ModDiscordBot-plugins/main/index.json";

// src/plugins.ts
var PLUGIN_ID = /^[a-z0-9][a-z0-9-]*$/;
function parsePluginList(value, log2) {
  const ids = [];
  for (const raw of (value ?? "").split(/[\s,]+/)) {
    const id = raw.trim().toLowerCase();
    if (!id) continue;
    if (!PLUGIN_ID.test(id)) {
      log2?.("warn", `Ignoring "${raw}" in PLUGINS: not a valid plugin id.`);
      continue;
    }
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}
function planSync(ids, catalog, installed, autoUpdate) {
  const byId = new Map(catalog.plugins.map((p) => [p.id, p]));
  return ids.map((id) => {
    const entry = byId.get(id);
    if (!entry) return { id, action: "missing" };
    const local = installed.get(id);
    if (local === void 0 || local === null) return { id, action: "install" };
    if (!isNewerVersion(entry.version, local)) return { id, action: "current", version: local };
    if (!autoUpdate) return { id, action: "outdated", version: local, latest: entry.version };
    return { id, action: "update", from: local, to: entry.version };
  });
}
async function syncPlugins(options) {
  const { dataDir, ids, autoUpdate, log: log2 } = options;
  if (ids.length === 0) return;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const client = new StoreCatalogClient({ dataDir, fetchFn, onLog: () => {
  } });
  const { catalog, error } = await client.fetch(options.storeUrl ?? DEFAULT_STORE_URL);
  if (!catalog || error) {
    log2("warn", `Could not reach the plugin store (${error ?? "no catalog"}); starting with installed plugins.`);
    return;
  }
  const installed = /* @__PURE__ */ new Map();
  for (const plugin of listInstalledPlugins(dataDir, [])) {
    installed.set(plugin.id, plugin.invalidManifest ? null : plugin.version);
  }
  const installer = new PluginInstaller({ dataDir, fetchFn });
  for (const step of planSync(ids, catalog, installed, autoUpdate)) {
    switch (step.action) {
      case "missing":
        log2("warn", `${step.id}: not found in the store. Check the id in PLUGINS.`);
        continue;
      case "current":
        log2("info", `${step.id}: up to date (${step.version})`);
        continue;
      case "outdated":
        log2("info", `${step.id}: ${step.version} installed, ${step.latest} available (auto update is off)`);
        continue;
    }
    try {
      const result = await installer.install(step.id, catalog);
      const versions = new Map(catalog.plugins.map((p) => [p.id, p.version]));
      for (const id of result.installed) {
        if (id === step.id && step.action === "update") {
          log2("info", `${id}: updated ${step.from} -> ${step.to}`);
        } else {
          log2("info", `${id}: installed ${versions.get(id) ?? ""}`.trimEnd());
        }
        installed.set(id, versions.get(id) ?? null);
      }
    } catch (err2) {
      const message = err2 instanceof Error ? err2.message : String(err2);
      log2("error", `${step.id}: install failed: ${message}`);
    }
  }
}

// src/setup.ts
prepareEnvironment(import.meta.dirname);
var log = (level, message) => {
  process.stdout.write(`${(/* @__PURE__ */ new Date()).toISOString()} [${level}] store: ${message}
`);
};
if (process.env.MODDISCORDBOT_SAFE_MODE !== "1") {
  await syncPlugins({
    dataDir: process.env.MODDISCORDBOT_DATA,
    ids: parsePluginList(process.env.PLUGINS, log),
    autoUpdate: process.env.PLUGINS_AUTO_UPDATE !== "0",
    log
  });
}

// src/register-console.ts
import path15 from "node:path";

// ../../packages/core/src/headless-console.ts
var registeredStarter = null;
function setHeadlessConsole(start) {
  registeredStarter = start;
}
function getHeadlessConsole() {
  return registeredStarter;
}

// src/console.ts
import readline from "node:readline";

// src/env-file.ts
import fs12 from "node:fs";
import path14 from "node:path";
import { parseEnv as parseEnv2 } from "node:util";
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function setEnvValue(filePath, key, value) {
  const dir = path14.dirname(filePath);
  fs12.mkdirSync(dir, { recursive: true });
  const newLine = `${key}=${value}`;
  if (!fs12.existsSync(filePath)) {
    fs12.writeFileSync(filePath, `${newLine}
`, "utf8");
    return;
  }
  const raw = fs12.readFileSync(filePath, "utf8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const hadTrailingNewline = raw.endsWith("\n");
  const lines = raw.split(/\r?\n/);
  if (hadTrailingNewline) {
    lines.pop();
  }
  const pattern = new RegExp(`^\\s*${escapeRegExp(key)}\\s*=`);
  let replaced = false;
  for (let i2 = 0; i2 < lines.length; i2 += 1) {
    if (pattern.test(lines[i2])) {
      lines[i2] = newLine;
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    if (lines.length === 1 && lines[0] === "") {
      lines[0] = newLine;
    } else {
      lines.push(newLine);
    }
  }
  const content = `${lines.join(eol)}${hadTrailingNewline || !replaced ? eol : ""}`;
  fs12.writeFileSync(filePath, content, "utf8");
}
function updatePluginsEnv(filePath, action, pluginId) {
  const normalizedId = pluginId.trim().toLowerCase();
  let existingRaw;
  if (fs12.existsSync(filePath)) {
    const parsed = parseEnv2(fs12.readFileSync(filePath, "utf8"));
    existingRaw = parsed.PLUGINS;
  }
  const ids = parsePluginList(existingRaw);
  const index = ids.indexOf(normalizedId);
  if (action === "add" && normalizedId && index === -1) {
    ids.push(normalizedId);
  } else if (action === "remove" && index !== -1) {
    ids.splice(index, 1);
  }
  setEnvValue(filePath, "PLUGINS", ids.join(","));
  return ids;
}

// src/locales.ts
var LOCALES = { "en": { "startup.hint": 'Type "help" for available commands.', "common.restartHint": "Restart the server from the panel to apply changes.", "common.unknownCommand": 'Unknown command "{command}". Type "help" to see available commands.', "common.error": "Error: {message}", "common.pluginNotFound": 'Plugin "{id}" is not installed.', "common.yes": "yes", "common.no": "no", "common.unset": "(unset)", "common.defaultTag": "(default)", "common.enabled": "enabled", "common.disabled": "disabled", "help.header": "Available commands:", "help.footer": 'Type "help <command>" for details on a specific command.', "help.unknown": 'No help available for unknown command "{command}".', "help.usage": "Usage: {usage}", "help.cmd.help": "Show available commands or details for one command", "help.cmd.status": "Show connection state and loaded plugins", "help.cmd.invite": "Print the bot invite URL", "help.cmd.plugins": "List installed plugins and their status", "help.cmd.enable": "Enable an installed plugin", "help.cmd.disable": "Disable an installed plugin", "help.cmd.config": "View, edit, or reset a plugin's configuration", "help.cmd.store": "Browse, install, or remove plugins from the store", "help.cmd.language": "Show or change the console language", "help.cmd.stop": "Gracefully stop the bot", "help.usage.help": "help [command]", "help.usage.status": "status", "help.usage.invite": "invite", "help.usage.plugins": "plugins", "help.usage.enable": "enable <id>", "help.usage.disable": "disable <id>", "help.usage.config": "config <id> | config <id> <key> <value...> | config <id> reset [key]", "help.usage.store": "store | store install <id> | store remove <id>", "help.usage.language": "language [en|zh-TW|system]", "help.usage.stop": "stop", "status.stateOnline": "Status: online as {tag} ({id})", "status.stateError": "Status: error [{code}] {message}", "status.stateOther": "Status: {status}", "status.pluginsHeader": "Loaded plugins:", "status.noPlugins": "Loaded plugins: (none)", "invite.url": "Invite URL: {url}", "invite.notConnected": "Not connected yet. Wait for the bot to come online and try again.", "plugins.empty": "No plugins installed.", "plugins.header": "Installed plugins:", "plugins.item": "  {id}@{version} [{enabled} / {state}] - {name}", "plugins.itemError": "    error: {error}", "plugins.enabled": 'Plugin "{id}" enabled.', "plugins.disabled": 'Plugin "{id}" disabled.', "config.header": "Configuration for {id} ({name}):", "config.note": "Note: {note}", "config.noSchema": 'Plugin "{id}" has no configurable settings.', "config.invalidManifest": 'Plugin "{id}" has an invalid manifest and cannot be configured.', "config.unknownKey": 'Unknown config key "{key}" for plugin "{id}".', "config.updated": "Updated {id}.{key} = {value}.", "config.resetKey": "Reset {id}.{key} to default.", "config.resetAll": 'Reset all settings for "{id}" to defaults.', "config.validationFailed": 'Invalid value for "{key}": {reason}', "config.err.type": "expected a {type} value", "config.err.required": "value is required", "config.err.min": "must be at least {min}", "config.err.max": "must be at most {max}", "config.err.integer": "must be a whole number", "config.err.option": "must be one of: {options}", "config.err.unknown": "unknown config key", "config.meta.required": "required", "config.meta.integer": "integer", "config.meta.min": "min: {min}", "config.meta.max": "max: {max}", "config.meta.options": "options: {options}", "store.fetching": "Fetching plugin store catalog...", "store.fetchFailed": "Failed to fetch store catalog: {error}", "store.usingCache": "Warning: could not reach store ({error}); showing cached catalog.", "store.empty": "No plugins found in the store.", "store.header": "Store plugins:", "store.statusInstalled": "installed", "store.statusUpdate": "update available: {current} -> {latest}", "store.statusAvailable": "available", "store.installed": "Installed: {plugins}.", "store.removed": 'Removed plugin "{id}".', "store.removeBlocked": 'Cannot remove "{id}" because it is required by: {dependents}.', "store.invalidSubcommand": 'Unknown store subcommand "{sub}". Usage: {usage}', "language.current": "Current language: {current} (setting: {setting})", "language.available": "Available: {available}", "language.changed": "Console language set to {current} (saved MODDISCORDBOT_LANGUAGE={setting} in .env).", "language.invalid": 'Unsupported language "{code}". Available: {available}', "stop.stopping": "Stopping bot..." }, "zh-TW": { "startup.hint": '\u8F38\u5165 "help" \u67E5\u770B\u53EF\u7528\u6307\u4EE4\u3002', "common.restartHint": "\u8ACB\u5F9E\u9762\u677F\u91CD\u65B0\u555F\u52D5\u4F3A\u670D\u5668\u4EE5\u5957\u7528\u8B8A\u66F4\u3002", "common.unknownCommand": '\u672A\u77E5\u6307\u4EE4 "{command}"\u3002\u8F38\u5165 "help" \u67E5\u770B\u53EF\u7528\u6307\u4EE4\u3002', "common.error": "\u932F\u8AA4\uFF1A{message}", "common.pluginNotFound": '\u5C1A\u672A\u5B89\u88DD\u63D2\u4EF6 "{id}"\u3002', "common.yes": "\u662F", "common.no": "\u5426", "common.unset": "\uFF08\u672A\u8A2D\u5B9A\uFF09", "common.defaultTag": "\uFF08\u9810\u8A2D\uFF09", "common.enabled": "\u5DF2\u555F\u7528", "common.disabled": "\u5DF2\u505C\u7528", "help.header": "\u53EF\u7528\u6307\u4EE4\uFF1A", "help.footer": '\u8F38\u5165 "help <\u6307\u4EE4>" \u67E5\u770B\u7279\u5B9A\u6307\u4EE4\u7684\u8AAA\u660E\u3002', "help.unknown": '\u627E\u4E0D\u5230\u672A\u77E5\u6307\u4EE4 "{command}" \u7684\u8AAA\u660E\u3002', "help.usage": "\u7528\u6CD5\uFF1A{usage}", "help.cmd.help": "\u986F\u793A\u53EF\u7528\u6307\u4EE4\u6216\u7279\u5B9A\u6307\u4EE4\u7684\u8AAA\u660E", "help.cmd.status": "\u986F\u793A\u9023\u7DDA\u72C0\u614B\u8207\u5DF2\u8F09\u5165\u7684\u63D2\u4EF6", "help.cmd.invite": "\u986F\u793A\u6A5F\u5668\u4EBA\u9080\u8ACB\u9023\u7D50", "help.cmd.plugins": "\u5217\u51FA\u5DF2\u5B89\u88DD\u7684\u63D2\u4EF6\u8207\u72C0\u614B", "help.cmd.enable": "\u555F\u7528\u5DF2\u5B89\u88DD\u7684\u63D2\u4EF6", "help.cmd.disable": "\u505C\u7528\u5DF2\u5B89\u88DD\u7684\u63D2\u4EF6", "help.cmd.config": "\u67E5\u770B\u3001\u4FEE\u6539\u6216\u91CD\u8A2D\u63D2\u4EF6\u8A2D\u5B9A", "help.cmd.store": "\u700F\u89BD\u3001\u5B89\u88DD\u6216\u79FB\u9664\u5546\u5E97\u63D2\u4EF6", "help.cmd.language": "\u986F\u793A\u6216\u5207\u63DB\u4E3B\u63A7\u53F0\u8A9E\u8A00", "help.cmd.stop": "\u5B89\u5168\u505C\u6B62\u6A5F\u5668\u4EBA", "help.usage.help": "help [\u6307\u4EE4]", "help.usage.status": "status", "help.usage.invite": "invite", "help.usage.plugins": "plugins", "help.usage.enable": "enable <id>", "help.usage.disable": "disable <id>", "help.usage.config": "config <id> | config <id> <key> <\u503C...> | config <id> reset [key]", "help.usage.store": "store | store install <id> | store remove <id>", "help.usage.language": "language [en|zh-TW|system]", "help.usage.stop": "stop", "status.stateOnline": "\u72C0\u614B\uFF1A\u5DF2\u4E0A\u7DDA\uFF0C\u8EAB\u5206\u70BA {tag} ({id})", "status.stateError": "\u72C0\u614B\uFF1A\u932F\u8AA4 [{code}] {message}", "status.stateOther": "\u72C0\u614B\uFF1A{status}", "status.pluginsHeader": "\u5DF2\u8F09\u5165\u7684\u63D2\u4EF6\uFF1A", "status.noPlugins": "\u5DF2\u8F09\u5165\u7684\u63D2\u4EF6\uFF1A\uFF08\u7121\uFF09", "invite.url": "\u9080\u8ACB\u9023\u7D50\uFF1A{url}", "invite.notConnected": "\u5C1A\u672A\u9023\u7DDA\uFF0C\u8ACB\u7B49\u5F85\u6A5F\u5668\u4EBA\u4E0A\u7DDA\u5F8C\u518D\u8A66\u3002", "plugins.empty": "\u5C1A\u672A\u5B89\u88DD\u4EFB\u4F55\u63D2\u4EF6\u3002", "plugins.header": "\u5DF2\u5B89\u88DD\u7684\u63D2\u4EF6\uFF1A", "plugins.item": "  {id}@{version} [{enabled} / {state}] - {name}", "plugins.itemError": "    \u932F\u8AA4\uFF1A{error}", "plugins.enabled": '\u5DF2\u555F\u7528\u63D2\u4EF6 "{id}"\u3002', "plugins.disabled": '\u5DF2\u505C\u7528\u63D2\u4EF6 "{id}"\u3002', "config.header": "{id}\uFF08{name}\uFF09\u7684\u8A2D\u5B9A\uFF1A", "config.note": "\u8AAA\u660E\uFF1A{note}", "config.noSchema": '\u63D2\u4EF6 "{id}" \u6C92\u6709\u53EF\u8ABF\u6574\u7684\u8A2D\u5B9A\u9805\u76EE\u3002', "config.invalidManifest": '\u63D2\u4EF6 "{id}" \u7684 manifest \u7121\u6548\uFF0C\u7121\u6CD5\u8A2D\u5B9A\u3002', "config.unknownKey": '\u63D2\u4EF6 "{id}" \u6C92\u6709\u540D\u70BA "{key}" \u7684\u8A2D\u5B9A\u9805\u76EE\u3002', "config.updated": "\u5DF2\u66F4\u65B0 {id}.{key} = {value}\u3002", "config.resetKey": "\u5DF2\u5C07 {id}.{key} \u91CD\u8A2D\u70BA\u9810\u8A2D\u503C\u3002", "config.resetAll": '\u5DF2\u5C07\u63D2\u4EF6 "{id}" \u7684\u6240\u6709\u8A2D\u5B9A\u91CD\u8A2D\u70BA\u9810\u8A2D\u503C\u3002', "config.validationFailed": '"{key}" \u7684\u503C\u7121\u6548\uFF1A{reason}', "config.err.type": "\u9700\u8981 {type} \u985E\u578B\u7684\u503C", "config.err.required": "\u6B64\u6B04\u4F4D\u70BA\u5FC5\u586B", "config.err.min": "\u6578\u503C\u4E0D\u53EF\u5C0F\u65BC {min}", "config.err.max": "\u6578\u503C\u4E0D\u53EF\u5927\u65BC {max}", "config.err.integer": "\u5FC5\u9808\u70BA\u6574\u6578", "config.err.option": "\u5FC5\u9808\u70BA\u4EE5\u4E0B\u9078\u9805\u4E4B\u4E00\uFF1A{options}", "config.err.unknown": "\u672A\u77E5\u7684\u8A2D\u5B9A\u9805\u76EE", "config.meta.required": "\u5FC5\u586B", "config.meta.integer": "\u6574\u6578", "config.meta.min": "\u6700\u5C0F\u503C\uFF1A{min}", "config.meta.max": "\u6700\u5927\u503C\uFF1A{max}", "config.meta.options": "\u9078\u9805\uFF1A{options}", "store.fetching": "\u6B63\u5728\u53D6\u5F97\u63D2\u4EF6\u5546\u5E97\u76EE\u9304...", "store.fetchFailed": "\u7121\u6CD5\u53D6\u5F97\u63D2\u4EF6\u5546\u5E97\u76EE\u9304\uFF1A{error}", "store.usingCache": "\u8B66\u544A\uFF1A\u7121\u6CD5\u9023\u7DDA\u81F3\u5546\u5E97\uFF08{error}\uFF09\uFF1B\u6539\u7528\u5FEB\u53D6\u76EE\u9304\u3002", "store.empty": "\u5546\u5E97\u4E2D\u6C92\u6709\u4EFB\u4F55\u63D2\u4EF6\u3002", "store.header": "\u5546\u5E97\u63D2\u4EF6\uFF1A", "store.statusInstalled": "\u5DF2\u5B89\u88DD", "store.statusUpdate": "\u53EF\u66F4\u65B0\uFF1A{current} -> {latest}", "store.statusAvailable": "\u53EF\u5B89\u88DD", "store.installed": "\u5DF2\u5B89\u88DD\uFF1A{plugins}\u3002", "store.removed": '\u5DF2\u79FB\u9664\u63D2\u4EF6 "{id}"\u3002', "store.removeBlocked": '\u7121\u6CD5\u79FB\u9664 "{id}"\uFF0C\u4EE5\u4E0B\u63D2\u4EF6\u4F9D\u8CF4\u5B83\uFF1A{dependents}\u3002', "store.invalidSubcommand": '\u672A\u77E5\u7684 store \u5B50\u6307\u4EE4 "{sub}"\u3002\u7528\u6CD5\uFF1A{usage}', "language.current": "\u76EE\u524D\u8A9E\u8A00\uFF1A{current}\uFF08\u8A2D\u5B9A\u503C\uFF1A{setting}\uFF09", "language.available": "\u53EF\u7528\u9078\u9805\uFF1A{available}", "language.changed": "\u4E3B\u63A7\u53F0\u8A9E\u8A00\u5DF2\u5207\u63DB\u70BA {current}\uFF08\u5DF2\u5BEB\u5165 .env\uFF1AMODDISCORDBOT_LANGUAGE={setting}\uFF09\u3002", "language.invalid": '\u4E0D\u652F\u63F4\u7684\u8A9E\u8A00 "{code}"\u3002\u53EF\u7528\u9078\u9805\uFF1A{available}', "stop.stopping": "\u6B63\u5728\u505C\u6B62\u6A5F\u5668\u4EBA..." } };

// src/i18n.ts
var FALLBACK_LANGUAGE = "en";
function normalizePosixLocale(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutEncoding = trimmed.split(".")[0].split("@")[0].trim();
  if (!withoutEncoding) return null;
  const upper = withoutEncoding.toUpperCase();
  if (upper === "C" || upper === "POSIX") return null;
  return withoutEncoding.replaceAll("_", "-");
}
function matchLanguage(locale, available) {
  if (!locale) return null;
  const trimmed = locale.trim();
  if (!trimmed) return null;
  const exact = available.find((lang) => lang.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const lower = trimmed.toLowerCase().replaceAll("_", "-");
  if (/^zh-(tw|hk|mo|hant)(-|$)/.test(lower)) {
    const zhTw = available.find((lang) => lang.toLowerCase() === "zh-tw");
    if (zhTw) return zhTw;
  }
  const base = lower.split("-")[0];
  if (base && base !== "zh") {
    const baseMatch = available.find((lang) => lang.toLowerCase() === base);
    if (baseMatch) return baseMatch;
  }
  return null;
}
function detectLanguage(preferredLocales, available) {
  for (const locale of preferredLocales) {
    const matched = matchLanguage(locale, available);
    if (matched) return matched;
  }
  return available.includes(FALLBACK_LANGUAGE) ? FALLBACK_LANGUAGE : available[0] ?? FALLBACK_LANGUAGE;
}
function getAvailableLanguages(locales = LOCALES) {
  const keys = Object.keys(locales);
  keys.sort((a, b) => {
    if (a === FALLBACK_LANGUAGE) return -1;
    if (b === FALLBACK_LANGUAGE) return 1;
    return a.localeCompare(b);
  });
  return keys;
}
function resolveConsoleLanguage(env = process.env, available = getAvailableLanguages(), intlLocale = Intl.DateTimeFormat().resolvedOptions().locale) {
  const rawSetting = env.MODDISCORDBOT_LANGUAGE?.trim();
  if (rawSetting && rawSetting.toLowerCase() !== "system") {
    const matched = matchLanguage(normalizePosixLocale(rawSetting) ?? rawSetting, available);
    if (matched) {
      return { language: matched, setting: matched };
    }
  }
  const candidates = [
    normalizePosixLocale(env.LC_ALL),
    normalizePosixLocale(env.LC_MESSAGES),
    normalizePosixLocale(env.LANG),
    intlLocale
  ];
  return {
    language: detectLanguage(candidates, available),
    setting: "system"
  };
}
function pickLocalizedText(text, language) {
  const keys = Object.keys(text);
  const matched = matchLanguage(language, keys);
  if (matched && text[matched]) {
    return text[matched];
  }
  return text.en;
}
function translate(language, key, vars, locales = LOCALES) {
  const available = getAvailableLanguages(locales);
  const resolved = matchLanguage(language, available) ?? FALLBACK_LANGUAGE;
  const template = locales[resolved]?.[key] ?? locales[FALLBACK_LANGUAGE]?.[key] ?? key;
  if (!vars) return template;
  return template.replace(
    /\{(\w+)\}/g,
    (all, name) => name in vars ? String(vars[name]) : all
  );
}

// src/console.ts
var COMMAND_NAMES = [
  "help",
  "status",
  "invite",
  "plugins",
  "enable",
  "disable",
  "config",
  "store",
  "language",
  "stop"
];
function parseConfigFieldValue(field, raw) {
  switch (field.type) {
    case "string":
    case "text":
    case "select":
      return { ok: true, value: raw };
    case "number": {
      const trimmed = raw.trim();
      if (trimmed.length === 0) return { ok: false, errorCode: "type" };
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return { ok: false, errorCode: "type" };
      return { ok: true, value: num };
    }
    case "boolean": {
      const lower = raw.trim().toLowerCase();
      if (lower === "true" || lower === "on" || lower === "yes" || lower === "1") {
        return { ok: true, value: true };
      }
      if (lower === "false" || lower === "off" || lower === "no" || lower === "0") {
        return { ok: true, value: false };
      }
      return { ok: false, errorCode: "type" };
    }
  }
}
function splitHeadAndRest(input, count) {
  const trimmed = input.trim();
  const head = [];
  let idx = 0;
  while (head.length < count && idx < trimmed.length) {
    while (idx < trimmed.length && /\s/.test(trimmed[idx])) idx += 1;
    if (idx >= trimmed.length) break;
    const start = idx;
    while (idx < trimmed.length && !/\s/.test(trimmed[idx])) idx += 1;
    head.push(trimmed.slice(start, idx));
  }
  while (idx < trimmed.length && /\s/.test(trimmed[idx])) idx += 1;
  return { head, rest: trimmed.slice(idx) };
}
function isCommandName(value) {
  return COMMAND_NAMES.includes(value);
}
function formatValidationReason(lang, field, errorCode) {
  switch (errorCode) {
    case "type":
      return translate(lang, "config.err.type", { type: field?.type ?? "valid" });
    case "required":
      return translate(lang, "config.err.required");
    case "min":
      return translate(lang, "config.err.min", { min: field?.min ?? 0 });
    case "max":
      return translate(lang, "config.err.max", { max: field?.max ?? 0 });
    case "integer":
      return translate(lang, "config.err.integer");
    case "option":
      return translate(lang, "config.err.option", {
        options: (field?.options ?? []).map((o) => o.value).join(", ")
      });
    default:
      return translate(lang, "config.err.unknown");
  }
}
function formatConfigValue(value, lang) {
  if (value === void 0 || value === null) {
    return translate(lang, "common.unset");
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return String(value);
}
function createConsoleDispatcher(options) {
  const {
    api,
    dataDir,
    envFilePath,
    env = process.env,
    output = process.stdout,
    fetchFn = globalThis.fetch,
    intlLocale
  } = options;
  const availableLanguages = getAvailableLanguages();
  let langState = resolveConsoleLanguage(env, availableLanguages, intlLocale);
  const t = (key, vars) => translate(langState.language, key, vars);
  const writeLine = (text) => {
    output.write(`${text}
`);
  };
  const getStoreUrl = () => env.STORE_URL?.trim() || DEFAULT_STORE_URL;
  const catalogClient = new StoreCatalogClient({
    dataDir,
    fetchFn,
    onLog: () => {
    }
  });
  const installer = new PluginInstaller({
    dataDir,
    fetchFn
  });
  const handleHelp = (args) => {
    const target = args[0]?.toLowerCase();
    if (target) {
      if (!isCommandName(target)) {
        writeLine(t("help.unknown", { command: args[0] }));
        return;
      }
      writeLine(t(`help.cmd.${target}`));
      writeLine(t("help.usage", { usage: t(`help.usage.${target}`) }));
      return;
    }
    writeLine(t("help.header"));
    const width = Math.max(...COMMAND_NAMES.map((c) => c.length)) + 2;
    for (const cmd of COMMAND_NAMES) {
      writeLine(`  ${cmd.padEnd(width)}${t(`help.cmd.${cmd}`)}`);
    }
    writeLine(t("help.footer"));
  };
  const handleStatus = () => {
    const state = api.getState();
    if (state.status === "online" && state.user) {
      writeLine(t("status.stateOnline", { tag: state.user.tag, id: state.user.id }));
    } else if (state.status === "error" && state.error) {
      writeLine(t("status.stateError", { code: state.error.code, message: state.error.message }));
    } else {
      writeLine(t("status.stateOther", { status: state.status }));
    }
    const plugins = api.getPlugins();
    if (plugins.length === 0) {
      writeLine(t("status.noPlugins"));
      return;
    }
    writeLine(t("status.pluginsHeader"));
    for (const p of plugins) {
      const detail = p.error ? ` - ${p.error}` : "";
      writeLine(`  - ${p.id}@${p.version} [${p.state}]${detail}`);
    }
  };
  const handleInvite = () => {
    const url = api.getInviteUrl();
    if (!url) {
      writeLine(t("invite.notConnected"));
      return;
    }
    writeLine(t("invite.url", { url }));
  };
  const handlePlugins = () => {
    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    if (installed.length === 0) {
      writeLine(t("plugins.empty"));
      return;
    }
    writeLine(t("plugins.header"));
    for (const plugin of installed) {
      const enabledLabel = plugin.enabled ? t("common.enabled") : t("common.disabled");
      const name = pickLocalizedText(plugin.name, langState.language);
      writeLine(
        t("plugins.item", {
          id: plugin.id,
          version: plugin.version || "?",
          enabled: enabledLabel,
          state: plugin.state,
          name
        })
      );
      if (plugin.error) {
        writeLine(t("plugins.itemError", { error: plugin.error }));
      }
    }
  };
  const handleEnableDisable = (args, enabled) => {
    const id = args[0]?.trim().toLowerCase();
    if (!id) {
      writeLine(t("help.usage", { usage: t(enabled ? "help.usage.enable" : "help.usage.disable") }));
      return;
    }
    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    if (!installed.some((p) => p.id === id)) {
      writeLine(t("common.pluginNotFound", { id }));
      return;
    }
    setPluginEnabledInConfig(dataDir, id, enabled);
    writeLine(t(enabled ? "plugins.enabled" : "plugins.disabled", { id }));
    writeLine(t("common.restartHint"));
  };
  const handleConfig = (rawRest) => {
    const { head, rest } = splitHeadAndRest(rawRest, 2);
    const id = head[0]?.toLowerCase();
    if (!id) {
      writeLine(t("help.usage", { usage: t("help.usage.config") }));
      return;
    }
    const installed = listInstalledPlugins(dataDir, api.getPlugins());
    const plugin = installed.find((p) => p.id === id);
    if (!plugin) {
      writeLine(t("common.pluginNotFound", { id }));
      return;
    }
    if (plugin.invalidManifest) {
      writeLine(t("config.invalidManifest", { id }));
      return;
    }
    const schema = plugin.configSchema ?? [];
    const sub = head[1];
    if (!sub) {
      const pluginName = pickLocalizedText(plugin.name, langState.language);
      writeLine(t("config.header", { id: plugin.id, name: pluginName }));
      if (plugin.settingsNote) {
        writeLine(t("config.note", { note: pickLocalizedText(plugin.settingsNote, langState.language) }));
      }
      if (schema.length === 0) {
        writeLine(t("config.noSchema", { id: plugin.id }));
        return;
      }
      for (const field2 of schema) {
        const hasConfigured = Object.prototype.hasOwnProperty.call(plugin.config, field2.key);
        const currentValue = hasConfigured ? plugin.config[field2.key] : field2.default;
        const formattedValue = formatConfigValue(currentValue, langState.language);
        const defaultSuffix = !hasConfigured && field2.default !== void 0 ? ` ${t("common.defaultTag")}` : "";
        const meta = [field2.type];
        if (field2.required) meta.push(t("config.meta.required"));
        if (field2.integer) meta.push(t("config.meta.integer"));
        if (field2.min !== void 0) meta.push(t("config.meta.min", { min: field2.min }));
        if (field2.max !== void 0) meta.push(t("config.meta.max", { max: field2.max }));
        if (field2.options && field2.options.length > 0) {
          const opts = field2.options.map((o) => {
            const label2 = pickLocalizedText(o.label, langState.language);
            return label2 && label2 !== o.value ? `${o.value} (${label2})` : o.value;
          }).join(", ");
          meta.push(t("config.meta.options", { options: opts }));
        }
        writeLine(`  ${field2.key} = ${formattedValue}${defaultSuffix} [${meta.join("; ")}]`);
        const label = pickLocalizedText(field2.label, langState.language);
        const desc = field2.description ? pickLocalizedText(field2.description, langState.language) : "";
        if (desc) {
          writeLine(`    ${label}: ${desc}`);
        } else if (label) {
          writeLine(`    ${label}`);
        }
      }
      return;
    }
    if (schema.length === 0) {
      if (plugin.settingsNote) {
        writeLine(t("config.note", { note: pickLocalizedText(plugin.settingsNote, langState.language) }));
      }
      writeLine(t("config.noSchema", { id: plugin.id }));
      return;
    }
    if (sub.toLowerCase() === "reset") {
      const targetKey = rest.trim();
      if (targetKey) {
        const field2 = schema.find((f) => f.key === targetKey);
        if (!field2) {
          writeLine(t("config.unknownKey", { id: plugin.id, key: targetKey }));
          return;
        }
        setPluginConfigInConfig(dataDir, plugin.id, { [targetKey]: null });
        writeLine(t("config.resetKey", { id: plugin.id, key: targetKey }));
        writeLine(t("common.restartHint"));
        return;
      }
      const resetValues = {};
      for (const field2 of schema) {
        resetValues[field2.key] = null;
      }
      for (const existingKey of Object.keys(plugin.config)) {
        resetValues[existingKey] = null;
      }
      setPluginConfigInConfig(dataDir, plugin.id, resetValues);
      writeLine(t("config.resetAll", { id: plugin.id }));
      writeLine(t("common.restartHint"));
      return;
    }
    const key = sub;
    if (rest.length === 0) {
      writeLine(t("help.usage", { usage: t("help.usage.config") }));
      return;
    }
    const field = schema.find((f) => f.key === key);
    if (!field) {
      writeLine(t("config.unknownKey", { id: plugin.id, key }));
      return;
    }
    const parsed = parseConfigFieldValue(field, rest);
    if (!parsed.ok) {
      writeLine(
        t("config.validationFailed", {
          key,
          reason: formatValidationReason(langState.language, field, parsed.errorCode)
        })
      );
      return;
    }
    const existingKnown = {};
    for (const f of schema) {
      if (Object.prototype.hasOwnProperty.call(plugin.config, f.key)) {
        existingKnown[f.key] = plugin.config[f.key];
      }
    }
    const merged = {
      ...applyConfigDefaults(schema, existingKnown),
      [key]: parsed.value
    };
    const errors = validateConfigValues(schema, merged);
    const errorEntries = Object.entries(errors);
    if (errorEntries.length > 0) {
      const fieldByKey = new Map(schema.map((f) => [f.key, f]));
      for (const [errKey, errCode] of errorEntries) {
        writeLine(
          t("config.validationFailed", {
            key: errKey,
            reason: formatValidationReason(langState.language, fieldByKey.get(errKey), errCode)
          })
        );
      }
      return;
    }
    setPluginConfigInConfig(dataDir, plugin.id, { [key]: parsed.value });
    writeLine(
      t("config.updated", {
        id: plugin.id,
        key,
        value: formatConfigValue(parsed.value, langState.language)
      })
    );
    writeLine(t("common.restartHint"));
  };
  const handleStore = async (args) => {
    const sub = args[0]?.toLowerCase();
    if (!sub) {
      writeLine(t("store.fetching"));
      const { catalog, fromCache, error } = await catalogClient.fetch(getStoreUrl());
      if (!catalog) {
        writeLine(t("store.fetchFailed", { error: error ?? "unknown error" }));
        return;
      }
      if (error && fromCache) {
        writeLine(t("store.usingCache", { error }));
      }
      if (catalog.plugins.length === 0) {
        writeLine(t("store.empty"));
        return;
      }
      const installed = listInstalledPlugins(dataDir, api.getPlugins());
      const installedById = new Map(installed.map((p) => [p.id, p]));
      const updates = findAvailableUpdates(catalog, installed);
      writeLine(t("store.header"));
      for (const entry of catalog.plugins) {
        const local = installedById.get(entry.id);
        let status;
        if (updates[entry.id] && local) {
          status = t("store.statusUpdate", { current: local.version, latest: entry.version });
        } else if (local) {
          status = t("store.statusInstalled");
        } else {
          status = t("store.statusAvailable");
        }
        const desc = pickLocalizedText(entry.description, langState.language);
        writeLine(`  ${entry.id}@${entry.version} [${status}] - ${desc}`);
      }
      return;
    }
    if (sub === "install") {
      const id = args[1]?.trim().toLowerCase();
      if (!id) {
        writeLine(t("help.usage", { usage: t("help.usage.store") }));
        return;
      }
      writeLine(t("store.fetching"));
      const { catalog, fromCache, error } = await catalogClient.fetch(getStoreUrl());
      if (!catalog) {
        writeLine(t("store.fetchFailed", { error: error ?? "unknown error" }));
        return;
      }
      if (error && fromCache) {
        writeLine(t("store.usingCache", { error }));
      }
      const result = await installer.install(id, catalog);
      const updatedIds = updatePluginsEnv(envFilePath, "add", id);
      env.PLUGINS = updatedIds.join(",");
      writeLine(t("store.installed", { plugins: result.installed.join(", ") }));
      writeLine(t("common.restartHint"));
      return;
    }
    if (sub === "remove") {
      const id = args[1]?.trim().toLowerCase();
      if (!id) {
        writeLine(t("help.usage", { usage: t("help.usage.store") }));
        return;
      }
      try {
        await installer.remove(id);
      } catch (err2) {
        if (err2 instanceof StoreError && err2.code === "IN_USE" && err2.dependents?.length) {
          writeLine(
            t("store.removeBlocked", {
              id,
              dependents: err2.dependents.join(", ")
            })
          );
          return;
        }
        throw err2;
      }
      const updatedIds = updatePluginsEnv(envFilePath, "remove", id);
      env.PLUGINS = updatedIds.join(",");
      writeLine(t("store.removed", { id }));
      writeLine(t("common.restartHint"));
      return;
    }
    writeLine(t("store.invalidSubcommand", { sub: args[0], usage: t("help.usage.store") }));
  };
  const handleLanguage = (args) => {
    const choices = [...availableLanguages, "system"];
    const rawCode = args[0]?.trim();
    if (!rawCode) {
      writeLine(
        t("language.current", {
          current: langState.language,
          setting: langState.setting
        })
      );
      writeLine(t("language.available", { available: choices.join(", ") }));
      return;
    }
    if (rawCode.toLowerCase() === "system") {
      env.MODDISCORDBOT_LANGUAGE = "system";
      setEnvValue(envFilePath, "MODDISCORDBOT_LANGUAGE", "system");
      langState = resolveConsoleLanguage(env, availableLanguages, intlLocale);
      writeLine(
        t("language.changed", {
          current: langState.language,
          setting: "system"
        })
      );
      return;
    }
    const matched = matchLanguage(rawCode, availableLanguages);
    if (!matched) {
      writeLine(
        t("language.invalid", {
          code: rawCode,
          available: choices.join(", ")
        })
      );
      return;
    }
    env.MODDISCORDBOT_LANGUAGE = matched;
    setEnvValue(envFilePath, "MODDISCORDBOT_LANGUAGE", matched);
    langState = { language: matched, setting: matched };
    writeLine(
      t("language.changed", {
        current: langState.language,
        setting: matched
      })
    );
  };
  const executeLine = async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const { head, rest } = splitHeadAndRest(trimmed, 1);
    const cmd = head[0]?.toLowerCase() ?? "";
    const tokens = rest ? rest.split(/\s+/) : [];
    try {
      switch (cmd) {
        case "help":
          handleHelp(tokens);
          break;
        case "status":
          handleStatus();
          break;
        case "invite":
          handleInvite();
          break;
        case "plugins":
          handlePlugins();
          break;
        case "enable":
          handleEnableDisable(tokens, true);
          break;
        case "disable":
          handleEnableDisable(tokens, false);
          break;
        case "config":
          handleConfig(rest);
          break;
        case "store":
          await handleStore(tokens);
          break;
        case "language":
          handleLanguage(tokens);
          break;
        case "stop":
          writeLine(t("stop.stopping"));
          await api.shutdown();
          break;
        default:
          writeLine(t("common.unknownCommand", { command: head[0] }));
          break;
      }
    } catch (err2) {
      const message = err2 instanceof Error ? err2.message : String(err2);
      writeLine(t("common.error", { message }));
    }
  };
  return {
    executeLine,
    getLanguage: () => langState.language
  };
}
function startHeadlessConsole(options) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const dispatcher = createConsoleDispatcher(options);
  if (!input.readable || input.readableEnded) {
    return {
      executeLine: dispatcher.executeLine,
      getLanguage: dispatcher.getLanguage,
      close: () => {
      }
    };
  }
  output.write(`${translate(dispatcher.getLanguage(), "startup.hint")}
`);
  const rl = readline.createInterface({
    input,
    terminal: false
  });
  let queue = Promise.resolve();
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    rl.close();
  };
  rl.on("line", (line) => {
    queue = queue.then(
      () => dispatcher.executeLine(line),
      () => dispatcher.executeLine(line)
    );
  });
  rl.on("close", () => {
    closed = true;
  });
  input.on("error", () => {
    close();
  });
  return {
    executeLine: dispatcher.executeLine,
    getLanguage: dispatcher.getLanguage,
    close
  };
}

// src/register-console.ts
setHeadlessConsole((api) => {
  startHeadlessConsole({
    api,
    dataDir: process.env.MODDISCORDBOT_DATA,
    envFilePath: path15.join(import.meta.dirname, ".env")
  });
});

// ../../packages/core/src/bot.ts
import { Context as Context2 } from "cordis";
import { Events as Events2 } from "discord.js";

// ../../packages/discord/src/index.ts
import { Context, Service } from "cordis";
import {
  Client,
  DiscordjsErrorCodes,
  Events,
  GatewayIntentBits,
  MessageFlags,
  Partials,
  PermissionFlagsBits
} from "discord.js";
var PRIVILEGED_INTENTS = ["MessageContent", "GuildMembers", "GuildPresences"];
var NETWORK_ERROR_CODES = /* @__PURE__ */ new Set([
  "ENOTFOUND",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ECONNRESET",
  "EAI_AGAIN"
]);
var DEFAULT_DEPLOY_DEBOUNCE_MS = 2e3;
var DEFAULT_PARTIALS = [
  Partials.Message,
  Partials.Reaction,
  Partials.User,
  Partials.GuildMember
];
function resolveIntents(names, warn) {
  const bitSet = /* @__PURE__ */ new Set([GatewayIntentBits.Guilds]);
  const validNameSet = /* @__PURE__ */ new Set(["Guilds"]);
  const intentMap = GatewayIntentBits;
  for (const name of names) {
    if (Object.hasOwn(intentMap, name) && typeof intentMap[name] === "number") {
      bitSet.add(intentMap[name]);
      validNameSet.add(name);
    } else {
      warn?.(`Unknown gateway intent "${name}" ignored.`);
    }
  }
  return {
    bits: [...bitSet],
    validNames: [...validNameSet]
  };
}
function computePermissionBits(permissions) {
  let bits2 = 0n;
  const flagMap = PermissionFlagsBits;
  for (const name of permissions) {
    if (!Object.hasOwn(flagMap, name)) continue;
    const value = flagMap[name];
    if (typeof value === "bigint") {
      bits2 |= value;
    } else if (typeof value === "number") {
      bits2 |= BigInt(value);
    }
  }
  return bits2;
}
function buildInviteUrl(clientId, permissions) {
  const bits2 = computePermissionBits(permissions);
  return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&scope=bot%20applications.commands&permissions=${bits2.toString(10)}`;
}
function collectErrorChain(err2) {
  const chain = [];
  const seen = /* @__PURE__ */ new Set();
  let current = err2;
  while (current !== null && current !== void 0 && !seen.has(current) && chain.length < 6) {
    seen.add(current);
    if (typeof current === "object") {
      const rec = current;
      chain.push(rec);
      current = rec.cause;
    } else {
      chain.push({ message: String(current) });
      break;
    }
  }
  return chain;
}
function classifyError(err2, requestedIntents = []) {
  const chain = collectErrorChain(err2);
  for (const item of chain) {
    if (item.code === DiscordjsErrorCodes.TokenInvalid || item.status === 401) {
      return {
        code: "TOKEN_INVALID",
        message: "Invalid bot token. Please check your token and try again."
      };
    }
  }
  for (const item of chain) {
    const msg = typeof item.message === "string" ? item.message.toLowerCase() : "";
    if (item.code === 4014 || item.code === "4014" || item.closeCode === 4014 || item.code === DiscordjsErrorCodes.DisallowedIntents || msg.includes("disallowed intent")) {
      const requested = PRIVILEGED_INTENTS.filter((intent) => requestedIntents.includes(intent));
      const message = requested.length > 0 ? `Disallowed privileged intents (${requested.join(", ")}). Enable them in the Discord Developer Portal.` : "Disallowed privileged intents. Enable the required intents in the Discord Developer Portal.";
      return {
        code: "DISALLOWED_INTENTS",
        message
      };
    }
  }
  for (const item of chain) {
    const codeStr = typeof item.code === "string" ? item.code : "";
    const msg = typeof item.message === "string" ? item.message : "";
    const msgLower = msg.toLowerCase();
    const hasNetworkCode = NETWORK_ERROR_CODES.has(codeStr) || codeStr.startsWith("UND_ERR_");
    const hasNetworkMessage = msgLower.includes("fetch failed") || msg.includes("UND_ERR_") || [...NETWORK_ERROR_CODES].some((code) => msg.includes(code));
    if (hasNetworkCode || hasNetworkMessage) {
      return {
        code: "NETWORK",
        message: "Unable to connect to Discord. Check your network connection and try again."
      };
    }
  }
  const firstMessage = chain.find(
    (item) => typeof item.message === "string" && item.message.trim().length > 0
  )?.message;
  return {
    code: "UNKNOWN",
    message: typeof firstMessage === "string" && firstMessage.trim().length > 0 ? firstMessage.trim() : "An unexpected error occurred."
  };
}
function statesEqual(a, b) {
  if (a.status !== b.status) return false;
  if (a.user?.id !== b.user?.id || a.user?.tag !== b.user?.tag || a.user?.avatarUrl !== b.user?.avatarUrl) {
    return false;
  }
  if (a.error?.code !== b.error?.code || a.error?.message !== b.error?.message) {
    return false;
  }
  return true;
}
var DiscordPlugin = class extends Service {
  _rootCtx;
  _logger;
  _createClient;
  _intentBits;
  _requestedIntents;
  _deployDebounceMs;
  _deployCommandsEnabled;
  _client;
  _clientDestroyed = false;
  _state = { status: "stopped" };
  _commands = /* @__PURE__ */ new Map();
  _listeners = /* @__PURE__ */ new Set();
  _deployTimer = null;
  _lastDeployedJson = null;
  _sessionId = 0;
  _clientOptions;
  _pendingStartResolve = null;
  constructor(ctx, config = { intents: [] }) {
    super(ctx, "discord");
    this._rootCtx = ctx[Context.root];
    this._logger = ctx.logger("discord");
    this._createClient = config.createClient ?? ((options) => new Client(options));
    this._deployDebounceMs = config.deployDebounceMs ?? DEFAULT_DEPLOY_DEBOUNCE_MS;
    this._deployCommandsEnabled = config.deployCommands ?? true;
    this._clientOptions = config.clientOptions ?? {};
    const resolved = resolveIntents(config.intents ?? [], (msg) => this._logger.warn(msg));
    this._intentBits = resolved.bits;
    this._requestedIntents = resolved.validNames;
    this._client = this._buildClient();
    ctx.effect(() => () => this._dispose(), "discord:service");
  }
  get client() {
    return this._client;
  }
  get state() {
    return this._state;
  }
  async start(token) {
    if (this._state.status === "connecting" || this._state.status === "online") {
      await this.stop();
    }
    if (typeof token !== "string" || token.trim() === "") {
      this._setState({
        status: "error",
        error: {
          code: "TOKEN_MISSING",
          message: "Bot token is required."
        }
      });
      return;
    }
    if (this._clientDestroyed) {
      this._client = this._buildClient();
      this._clientDestroyed = false;
    }
    const sessionId = ++this._sessionId;
    this._setState({ status: "connecting" });
    await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (this._pendingStartResolve === finish) {
          this._pendingStartResolve = null;
        }
        resolve();
      };
      this._pendingStartResolve = finish;
      const onReady = () => {
        if (this._sessionId !== sessionId) return;
        finish();
      };
      this._client.once(Events.ClientReady, onReady);
      Promise.resolve().then(() => this._client.login(token)).then(() => {
        if (this._sessionId !== sessionId) {
          this._client.off(Events.ClientReady, onReady);
          finish();
        }
      }).catch((err2) => {
        this._client.off(Events.ClientReady, onReady);
        this._clientDestroyed = true;
        if (this._sessionId !== sessionId) {
          finish();
          return;
        }
        const classified = classifyError(err2, this._requestedIntents);
        this._logger.error("Failed to log in to Discord:", err2);
        this._setState({ status: "error", error: classified });
        finish();
      });
    });
  }
  async stop() {
    this._sessionId++;
    this._clearDeployTimer();
    this._lastDeployedJson = null;
    if (this._pendingStartResolve) {
      const resolve = this._pendingStartResolve;
      this._pendingStartResolve = null;
      resolve();
    }
    if (!this._clientDestroyed) {
      this._clientDestroyed = true;
      try {
        await this._client.destroy();
      } catch (err2) {
        this._logger.warn("Error while destroying Discord client:", err2);
      }
    }
    this._setState({ status: "stopped" });
  }
  command(cmd) {
    const name = cmd.data.name;
    return this.ctx.effect(() => {
      if (this._commands.has(name)) {
        throw new Error(`Duplicate slash command "${name}".`);
      }
      this._commands.set(name, cmd);
      this._scheduleDeploy();
      return () => {
        if (this._commands.get(name) === cmd) {
          this._commands.delete(name);
          this._scheduleDeploy();
        }
      };
    }, `discord:command:${name}`);
  }
  on(event, listener) {
    return this.ctx.effect(() => {
      const entry = { event, listener };
      this._listeners.add(entry);
      this._client.on(event, listener);
      return () => {
        this._listeners.delete(entry);
        this._client.off(event, listener);
      };
    }, `discord:on:${event}`);
  }
  inviteUrl(permissions) {
    const id = this._client.application?.id ?? this._client.user?.id ?? null;
    if (!id) return null;
    return buildInviteUrl(id, permissions);
  }
  _buildClient() {
    const client = this._createClient({
      partials: [...DEFAULT_PARTIALS],
      ...this._clientOptions,
      intents: this._intentBits
    });
    this._attachInternalListeners(client);
    for (const entry of this._listeners) {
      client.on(entry.event, entry.listener);
    }
    return client;
  }
  _attachInternalListeners(client) {
    client.on(Events.ClientReady, () => {
      if (client !== this._client) return;
      this._setState({
        status: "online",
        user: this._extractUser(client)
      });
      this._clearDeployTimer();
      if (this._deployCommandsEnabled) {
        void this._deployCommands();
      }
    });
    client.on(Events.ShardDisconnect, () => {
      if (client !== this._client) return;
      if (this._state.status === "online") {
        this._setState({ status: "connecting" });
      }
    });
    client.on(Events.ShardReconnecting, () => {
      if (client !== this._client) return;
      if (this._state.status === "online") {
        this._setState({ status: "connecting" });
      }
    });
    client.on(Events.ShardResume, () => {
      if (client !== this._client) return;
      if (this._state.status === "connecting" && client.user) {
        this._setState({
          status: "online",
          user: this._extractUser(client)
        });
      }
    });
    client.on(Events.ShardReady, () => {
      if (client !== this._client) return;
      if (this._state.status === "connecting" && client.user) {
        this._setState({
          status: "online",
          user: this._extractUser(client)
        });
      }
    });
    client.on(Events.Invalidated, () => {
      if (client !== this._client) return;
      this._setState({
        status: "error",
        error: {
          code: "UNKNOWN",
          message: "Discord session was invalidated."
        }
      });
      if (this._pendingStartResolve) {
        const resolve = this._pendingStartResolve;
        this._pendingStartResolve = null;
        resolve();
      }
    });
    client.on(Events.Error, (err2) => {
      if (client !== this._client) return;
      this._logger.error("Discord client error:", err2);
    });
    client.on(Events.ShardError, (err2) => {
      if (client !== this._client) return;
      this._logger.error("Discord shard error:", err2);
    });
    client.on(Events.InteractionCreate, (interaction) => {
      if (client !== this._client) return;
      void this._handleInteraction(interaction);
    });
  }
  _extractUser(client) {
    const user = client.user;
    if (!user) {
      return { id: "", tag: "", avatarUrl: null };
    }
    const avatarUrl = typeof user.displayAvatarURL === "function" ? user.displayAvatarURL() : null;
    return {
      id: user.id,
      tag: user.tag,
      avatarUrl: avatarUrl || null
    };
  }
  _setState(next) {
    if (statesEqual(this._state, next)) return;
    this._state = next;
    this._rootCtx.emit("discord/state", next);
  }
  _scheduleDeploy() {
    if (!this._deployCommandsEnabled) return;
    if (this._state.status !== "online") return;
    this._clearDeployTimer();
    this._deployTimer = setTimeout(() => {
      this._deployTimer = null;
      void this._deployCommands();
    }, this._deployDebounceMs);
    this._deployTimer.unref?.();
  }
  _clearDeployTimer() {
    if (this._deployTimer !== null) {
      clearTimeout(this._deployTimer);
      this._deployTimer = null;
    }
  }
  async _deployCommands() {
    if (!this._deployCommandsEnabled) return;
    if (this._state.status !== "online") return;
    const app = this._client.application;
    if (!app?.commands) {
      this._logger.warn("Cannot deploy slash commands: application commands manager is unavailable.");
      return;
    }
    const sorted = [...this._commands.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([, cmd]) => cmd.data);
    const serialized = JSON.stringify(sorted);
    if (serialized === this._lastDeployedJson) {
      return;
    }
    try {
      await app.commands.set(sorted);
      this._lastDeployedJson = serialized;
    } catch (err2) {
      this._logger.error("Failed to deploy slash commands:", err2);
    }
  }
  async _handleInteraction(interaction) {
    if (!interaction.isChatInputCommand()) return;
    const cmd = this._commands.get(interaction.commandName);
    if (!cmd) return;
    try {
      await cmd.execute(interaction);
    } catch (err2) {
      this._logger.error(`Slash command "/${interaction.commandName}" failed:`, err2);
      const payload = {
        content: "Something went wrong.",
        flags: MessageFlags.Ephemeral
      };
      try {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(payload);
        } else {
          await interaction.reply(payload);
        }
      } catch (replyErr) {
        this._logger.error("Failed to send error reply for interaction:", replyErr);
      }
    }
  }
  async _dispose() {
    this._sessionId++;
    this._clearDeployTimer();
    this._lastDeployedJson = null;
    if (this._pendingStartResolve) {
      const resolve = this._pendingStartResolve;
      this._pendingStartResolve = null;
      resolve();
    }
    if (!this._clientDestroyed) {
      this._clientDestroyed = true;
      try {
        await this._client.destroy();
      } catch (err2) {
        this._logger.warn("Error while destroying Discord client during dispose:", err2);
      }
    }
  }
};

// ../../packages/core/src/headless.ts
import { Options, PermissionFlagsBits as PermissionFlagsBits2 } from "discord.js";
function readHeadlessOptions(env = process.env) {
  const token = env.DISCORD_TOKEN?.trim() ?? "";
  return {
    token: token.length > 0 ? token : null,
    lowMemory: env.MODDISCORDBOT_LOW_MEMORY === "1"
  };
}
function lowMemoryClientOptions() {
  return {
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 50,
      PresenceManager: 0
    }),
    sweepers: {
      ...Options.DefaultSweeperSettings,
      messages: { interval: 3600, lifetime: 1800 }
    }
  };
}
function formatPluginList(plugins) {
  if (plugins.length === 0) return "Loaded plugins: (none)";
  const lines = plugins.map((p) => {
    const detail = p.error ? ` - ${p.error}` : "";
    return `  - ${p.id}@${p.version} [${p.state}]${detail}`;
  });
  return `Loaded plugins:
${lines.join("\n")}`;
}
function formatState(state) {
  if (state.status === "online" && state.user) {
    return `Online as ${state.user.tag} (${state.user.id})`;
  }
  if (state.status === "error" && state.error) {
    return `Error [${state.error.code}] ${state.error.message}`;
  }
  return `State: ${state.status}`;
}
function findMissingPermissions(required, granted) {
  const flags = PermissionFlagsBits2;
  if ((granted & PermissionFlagsBits2.Administrator) !== 0n) return [];
  return required.filter((name) => Object.hasOwn(flags, name) && (granted & flags[name]) === 0n);
}
function formatMissingPermissions(guild, missing, inviteUrl) {
  const fix = inviteUrl ? `Re-invite the bot with this link to grant them (it stays in the server): ${inviteUrl}` : "Grant them to the bot's role in Server Settings \u2192 Roles.";
  return `Server "${guild.name}" (${guild.id}) is missing permissions needed by plugins: ${missing.join(", ")}. ${fix}`;
}

// ../../packages/core/src/bot.ts
function formatError2(err2) {
  if (err2 instanceof Error) return err2.stack ?? err2.message;
  return String(err2);
}
async function main() {
  const paths = resolvePaths();
  installSharedModules(paths.plugins);
  const channel = createChannel();
  const logger = createLogger(paths.logs, channel);
  process.on("uncaughtException", (err2) => {
    logger.error("process", `Uncaught exception: ${formatError2(err2)}`);
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("process", `Unhandled rejection: ${formatError2(reason)}`);
  });
  const config = loadConfig(paths.data, (msg) => logger.warn("config", msg));
  const envSafeMode = process.env.MODDISCORDBOT_SAFE_MODE === "1";
  const safeMode = envSafeMode || Boolean(config.invalid);
  const root = new Context2();
  attachCordisLogger(root, logger);
  root.provide("paths", paths);
  if (config.invalid) {
    logger.error("config", `Invalid config.yml; forcing safe mode: ${config.invalid}`);
  } else if (envSafeMode) {
    logger.info("core", "Safe mode enabled; plugins will not be loaded.");
  }
  const loader = new PluginLoader(root, paths.plugins, config, logger, { safeMode });
  loader.scan();
  const headless = channel.isStandalone ? readHeadlessOptions() : null;
  if (headless?.lowMemory) {
    logger.info("core", "Low-memory mode: trimming discord.js caches.");
  }
  const discordFiber = root.use(DiscordPlugin, {
    intents: loader.intents(),
    deployCommands: !safeMode,
    ...headless?.lowMemory ? { clientOptions: lowMemoryClientOptions() } : {}
  });
  await discordFiber;
  const discordService = root.discord;
  const checkGuildPermissions = (guild) => {
    const me = guild.members.me;
    if (!me) return;
    const required = loader.permissions();
    const missing = findMissingPermissions(required, me.permissions.bitfield);
    if (missing.length === 0) return;
    logger.warn("discord", formatMissingPermissions(guild, missing, discordService.inviteUrl(required)));
  };
  let currentState = discordService.state;
  let invitePrinted = false;
  root.on("discord/state", (state) => {
    currentState = state;
    channel.send({ type: "state", state });
    if (!headless) return;
    logger.info("discord", formatState(state));
    if (state.status !== "online") return;
    if (!invitePrinted) {
      invitePrinted = true;
      const url = discordService.inviteUrl(loader.permissions());
      if (url) logger.info("discord", `Invite URL: ${url}`);
    }
    for (const guild of discordService.client.guilds.cache.values()) checkGuildPermissions(guild);
  });
  if (headless) {
    discordService.on(Events2.GuildCreate, (guild) => checkGuildPermissions(guild));
  }
  const plugins = await loader.loadAll();
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("core", "Shutting down...");
    try {
      await discordService.stop();
    } catch (err2) {
      logger.error("discord", `Error stopping discord: ${formatError2(err2)}`);
    }
    await loader.unloadAll();
    try {
      await discordFiber.dispose();
    } catch (err2) {
      logger.error("discord", `Error disposing discord plugin: ${formatError2(err2)}`);
    }
    logger.close();
    process.exit(0);
  };
  channel.onMessage((msg) => {
    switch (msg.type) {
      case "start":
        void discordService.start(msg.token).catch((err2) => {
          logger.error("discord", `Failed to start: ${formatError2(err2)}`);
        });
        break;
      case "stop":
        void discordService.stop().catch((err2) => {
          logger.error("discord", `Failed to stop: ${formatError2(err2)}`);
        });
        break;
      case "invite": {
        const url = discordService.inviteUrl(loader.permissions());
        channel.send({ type: "invite", url });
        break;
      }
      case "shutdown":
        void shutdown();
        break;
    }
  });
  channel.onDisconnect(() => {
    void shutdown();
  });
  channel.send({
    type: "ready",
    plugins,
    ...config.invalid ? { configError: config.invalid } : {}
  });
  if (headless) {
    process.once("SIGINT", () => void shutdown());
    process.once("SIGTERM", () => void shutdown());
    logger.info("core", formatPluginList(plugins));
    if (headless.token) {
      const startConsole = getHeadlessConsole();
      if (startConsole) {
        startConsole({
          getState: () => currentState,
          getInviteUrl: () => discordService.inviteUrl(loader.permissions()),
          getPlugins: () => plugins,
          shutdown
        });
      }
      void discordService.start(headless.token).catch((err2) => {
        logger.error("discord", `Failed to start: ${formatError2(err2)}`);
      });
    } else {
      logger.error("core", "DISCORD_TOKEN is not set. Put it in the .env file next to the bot and restart.");
      await shutdown();
    }
  }
}
await main();
//# sourceMappingURL=index.js.map
