export class MarkdownNode {
  constructor(type, attributes = {}, children = [], location = {}) {
    this.type = type;
    this.attributes = attributes;
    this.children = children;
    this.location = location;
  }

  transformAttributes(config) {
    if (this.type !== "tag") return { ...this.attributes };
    const definition = Object.hasOwn(config.tags, this.tag) && config.tags[this.tag];
    if (!definition) throw markdownError(this, `Unknown component "${this.tag}".`);
    const schema = definition.attributes || {};
    for (const key of Object.keys(this.attributes)) {
      if (!Object.hasOwn(schema, key)) throw markdownError(this, `Unknown attribute "${key}" on component "${this.tag}".`);
    }
    const result = {};
    for (const [key, rule] of Object.entries(schema)) {
      let value = Object.hasOwn(this.attributes, key) ? this.attributes[key] : undefined;
      if (value === undefined && Object.hasOwn(rule, "default")) value = rule.default;
      if (value === undefined) {
        if (rule.required) throw markdownError(this, `Component "${this.tag}" requires attribute "${key}".`);
        continue;
      }
      const expected = rule.type === Number ? "number" : rule.type === Boolean ? "boolean" : rule.type === Array ? "array" : rule.type === Object ? "object" : "string";
      const matchesType = expected === "array" ? Array.isArray(value) : expected === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === expected;
      if (!matchesType) throw markdownError(this, `Attribute "${key}" on component "${this.tag}" must be ${expected}.`);
      if (Array.isArray(rule.matches) && !rule.matches.includes(value)) throw markdownError(this, `Invalid value for "${key}" on component "${this.tag}".`);
      if (rule.matches instanceof RegExp && !rule.matches.test(String(value))) throw markdownError(this, `Invalid value for "${key}" on component "${this.tag}".`);
      if (typeof rule.validate === "function") {
        const findings = rule.validate(value);
        if (findings?.length) throw markdownError(this, findings[0].message || `Invalid value for "${key}".`);
      }
      result[key] = value;
    }
    return result;
  }

  transformChildren(config) {
    return this.children.map((child) => child?.transform ? child.transform(config) : child);
  }

  transform(config) {
    if (this.type === "tag") {
      const definition = Object.hasOwn(config.tags, this.tag) && config.tags[this.tag];
      if (!definition) throw markdownError(this, `Unknown component "${this.tag}".`);
      if (!this.selfClosing && definition.selfClosing) throw markdownError(this, `Component "${this.tag}" must be self-closing.`);
      return definition.transform(this, config);
    }
    const definition = config.nodes[this.type];
    if (!definition) return this.transformChildren(config);
    return definition.transform(this, config);
  }
}

export function markdownError(node, message) {
  return new Error(`${node.location?.file ? `${node.location.file}:` : "Markdown"}${node.location?.line ? ` line ${node.location.line}` : ""}: ${message}`);
}

export function makeTag(name, attributes = {}, children = []) {
  return { $$mdtype: "Tag", name, attributes, children };
}
