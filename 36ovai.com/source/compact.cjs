// Tokyo's editor rejects an ampersand anywhere in a submitted script.
// Terser can still simplify guarded statements. Rewrite only the logical
// ANDs it introduces, with an equivalent short-circuit false branch.
const { parse } = require('acorn');
const { minify } = require('terser');
const isBoolean = n =>
  n.type === 'UnaryExpression' && n.operator === '!' ||
  n.type === 'BinaryExpression' && /^(?:[!=]==?|[<>]=?|in|instanceof)$/.test(n.operator) ||
  n.type === 'LogicalExpression' && isBoolean(n.left) && isBoolean(n.right);

module.exports = async function compact(source) {
  const ast = parse(source, { ecmaVersion: 2022 });
  // Propagate whether a result is discarded. A short-circuit on a discarded
  // statement may yield zero. An observed result must keep its exact value.
  function emit(node, unused = false) {
    if (node.type === 'LogicalExpression' && node.operator === '&&') {
      const left = emit(node.left, unused);
      const right = emit(node.right, unused);
      const otherwise = unused ? '0' : isBoolean(node.left) ? '!1' :
        node.left.type === 'Identifier' ? left : null;
      if (otherwise == null) throw Error('Unexpected observed &&: ' + left.slice(0, 40));
      return '((' + left + ')?(' + right + '):' + otherwise + ')';
    }
    const keys = Object.values(node).flat().filter(c => c && typeof c.type === 'string');
    let out = '', at = node.start;
    for (const child of keys.sort((a,b)=>a.start-b.start)) {
      if (child.start < at) continue; // shorthand key duplicated as value
      let drop = node.type === 'ExpressionStatement' || node.test === child ||
        node.type === 'UnaryExpression' && node.operator === '!' ||
        node.type === 'SequenceExpression' && (child !== node.expressions.at(-1) || unused) ||
        node.type === 'ConditionalExpression' && child !== node.test && unused ||
        node.type === 'LogicalExpression' && unused ||
        node.type === 'UnaryExpression' && node.operator === 'void';
      out += source.slice(at, child.start) + emit(child, drop);
      at = child.end;
    }
    return out + source.slice(at, node.end);
  }
  const printed = (await minify(emit(ast),{ecma:2020,compress:false,mangle:false})).code;
  return mergeDeclarations(printed);
};
// Join same-scope declarations separated only by an expression statement.
// let a=f(); g(a); let b=h() becomes let a=f(),b=(g(a),h()).
// The expression still runs after a and before b, including its TDZ.
function mergeDeclarations(source) {
  const changes = [];
  function visit(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'BlockStatement') {
      const list = node.body;
      const local = v => v?.type === 'VariableDeclaration' && v.kind === 'let';
      for (let i = 0; i < list.length - 2; i++) {
        const [first, effect, next] = list.slice(i, i + 3);
        if (!local(first) || effect.type !== 'ExpressionStatement' || !local(next)) continue;
        const entry = next.declarations[0];
        if (entry.id.type !== 'Identifier' || !entry.init) continue;
        if (!source.slice(first.start,first.end).endsWith(';')) continue;
        const bar = source.indexOf('=',entry.id.end);
        if (bar === -1 || bar >= entry.init.start) continue;
        // Preserve the original parentheses around the initial value.
        const end = entry.end;
        changes.push([first.end-1, effect.start, ',' + entry.id.name + '=(']);
        changes.push([effect.end-1, bar+1, ',']);
        changes.push([end, end, ')']);
      }
    }
    for (const k of Object.values(node)) Array.isArray(k) ? k.forEach(visit) : visit(k);
  }
  visit(parse(source,{ecmaVersion:2022}));
  // At equal positions insert the closing parenthesis after replacing the semicolon.
  for (const [a,b,t] of changes.sort((a,b)=>b[0]-a[0] || b[1]-a[1]))
    source = source.slice(0,a) + t + source.slice(b);
  return source;
}
