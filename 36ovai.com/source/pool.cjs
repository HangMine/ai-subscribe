// Editor budget counts characters, including property names. Factor repeated
// literal keys into local constants. AST positions avoid touching regular
// expressions, markup, object keys, directives or user-visible text.
const { parse } = require('acorn');
function pool(source, selectors) {
  const ast = parse(source, { ecmaVersion: 2022 });
  const refs = new Map();
  const patterns = [];
  function collect(node, parent) {
    if (!node || typeof node.type !== 'string') return;
    let key, prop;
    if (node.regex) patterns.push(node);
    if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
      key = node.property.name;
      prop = true;
    } else if (node.type === 'Literal' && typeof node.value === 'string' && !parent.directive && parent.key !== node) {
      key = node.value;
    }
    if (key && key.length) {
      const group = refs.get(key) || [];
      const start = prop ? node.property.start - (node.optional ? 0 : 1) : node.start;
      if (!prop || source.slice(start, node.end) === (node.optional ? '' : '.') + key) {
        group.push({ start, end: node.end, prop });
        refs.set(key, group);
      }
    }
    for (const v of Object.values(node)) {
      if (Array.isArray(v)) for (const c of v) collect(c, node);
      else if (v && typeof v.type === 'string') collect(v, node);
    }
  }
  collect(ast);
  // Pool localized UI text and selectors with the shared styles. Never pack JS,
  // computed names or dynamic values. Each mangled identifier costs one UTF-16
  // unit, so measure exact inline savings against declaration + LZ77 budget.
  const vars = [],
    edits = [],
    names = [],
    packed = [];
  const declaration = 'const [defs, lines, logo, common] = unpack(commonPack);';
  const begin = source.indexOf(declaration),
    end = source.lastIndexOf("if (doc.readyState === 'loading'");
  if (begin < 0 || end < begin) throw Error('missing render boundaries');
  for (const [k, uses] of refs) {
    const value = JSON.stringify(k);
    const saved = uses.reduce((sum, { start, end, prop }) => sum + end - start - (prop ? 3 : 1), 0);
    const inRender = uses.every((u) => u.start > begin + declaration.length && u.end < end);
    if (inRender && !/[+&<]/.test(k) && saved > 2 + Math.floor((k.length + 3) * 0.25)) {
      packed.push([k, uses]);
      continue;
    }
    if (saved <= value.length + 3) continue;
    const id = '__literal' + vars.length;
    vars.push(id + '=' + value);
    for (const { start, end, prop } of uses) edits.push({ start, end, text: prop ? '[' + id + ']' : id });
  }
  // Static non-stateful pattern literals can share the strings dictionary.
  // Source text comes from the parsed script only. Flags and escapes are exact.
  // Never share lastIndex for global or sticky matchers.
  const literals = [], matchers = [], keys = new Map();
  for (const { start, end: stop, regex: { pattern, flags } } of patterns) {
    if (start <= begin + declaration.length || stop >= end ||
        stop - start < 6 || (flags && flags !== 'i') || /[+&<]/.test(pattern)) continue;
    const key = flags + '/' + pattern;
    if (!keys.has(key)) {
      keys.set(key, '__re' + literals.length);
      literals.push(flags ? [pattern, flags] : [pattern]);
      matchers.push(keys.get(key));
    }
    edits.push({ start, end: stop, text: keys.get(key) });
  }
  selectors.push(literals);
  names.push('__patterns');
  const insertion = begin + declaration.length;
  edits.push({
    start: insertion, end: insertion,
    text: "const [" + matchers.join(',') + "]=__patterns.map(([s,f])=>new RegExp(s,f));",
  });
  packed.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  for (const [k, uses] of packed) {
    const id = '__selector' + names.length;
    names.push(id);
    selectors.push(k);
    for (const { start, end, prop } of uses) edits.push({ start, end, text: prop ? '[' + id + ']' : id });
  }
  edits.push({
    start: begin,
    end: begin + declaration.length,
    text: declaration.replace('common]', 'common,[' + names.join(',') + '],iconAttrs]'),
  });
  const start = ast.body[0].body.body[0].end;
  edits.push({ start, end: start, text: 'const ' + vars.join(',') + ';' });
  for (const e of edits.sort((a, b) => b.start - a.start)) source = source.slice(0, e.start) + e.text + source.slice(e.end);
  return source;
}
module.exports = pool;
