// LZ77 for CSS, SVG and static strings only. The build optimizes the token
// sequence offline. The client only reads a small binary probability tree.
// Two NFC-stable BMP ranges, U+3400–9FFF and U+AC00–D78F. A pair
// of digits stays below 2^31, including the renormalization step.
const radix = 38800;
const alphabet = (x) => String.fromCharCode(x + (x < 0x6c00 ? 0x3400 : 0x4000));
const lg = (n) => 31 - Math.clz32(n);
// Context zero is reserved for lengths and distances. Split the previous byte
// by its high two bits to distinguish ASCII, UTF-8 starts and continuations.
const contexts = 5;
const kind = (b) => ((b >> 6) + 1) * 256;
const distance = (l) => 32 + Math.min(3, l) * 16;
const sizeContext = 16;

// Each option is the nearest previous match for its length. Match distances
// are relative to the common dictionary plus this module's output so far.
function options(b, start) {
  const hash = new Map(),
    matches = [];
  for (let i = 0; i < b.length; i++) {
    const key = b[i] * 65536 + b[i + 1] * 256 + b[i + 2];
    const prev = hash.get(key) || [];
    if (i >= start) {
      const choices = [];
      let best = 2;
      for (let j = prev.length - 1; j >= 0 && prev.length - j <= 768; j--) {
        const p = prev[j],
          d = i - p;
        if (d >= 65536) break;
        let n = 3;
        while (i + n < b.length && b[i + n] === b[p + n]) n++;
        if (n > best) {
          choices.push([n, d]);
          best = n;
        }
        if (n > 768) break;
      }
      matches[i] = choices;
    }
    prev.push(i);
    hash.set(key, prev);
  }
  return matches;
}
function select(b, start, opts, model) {
  const cost = new Float64Array(contexts * 512);
  for (let i = 2; i < cost.length; i++) {
    const count = model[i] + 1,
      sum = count + model[i ^ 1] + 1;
    cost[i] = -Math.log2(count / sum);
  }
  function price(n, key, val) {
    let c = 0,
      k = 1;
    for (let j = n - 1; j >= 0; j--) {
      const a = (val >> j) & 1;
      c += cost[2 * (key | k) + a];
      k = k * 2 + a;
    }
    return c;
  }
  const lens = Array.from({ length: 16 }, (_, i) => price(4, sizeContext, i) + i);
  const dist = lens.map((_, i) => lens.map((_, j) => price(4, distance(i), j) + j));
  const bytesCost = Array.from({ length: contexts }, (_, i) => Array.from({ length: 256 }, (_, v) => price(8, i * 256, v)));
  const path = [new Float64Array(b.length + 1), new Float64Array(b.length + 1)],
    decisions = [];
  for (let i = b.length - 1; i >= start; i--) {
    const lit = bytesCost[kind(b[i - 1]) / 256][b[i]] + path[0][i + 1];
    let min = Infinity,
      d = 0,
      n = 0;
    for (const [max, offset] of opts[i]) {
      const j = lg(offset);
      for (let k = 3; k <= max; k++) {
        const l = lg(k - 2),
          v = dist[l][j] + lens[l] + path[1][i + k];
        if (v < min) {
          min = v;
          d = offset;
          n = k;
        }
      }
    }
    const pick = [];
    for (let prev = 0; prev < 2; prev++) {
      const a = cost[6 + prev * 4] + lit,
        m = cost[7 + prev * 4] + min;
      path[prev][i] = Math.min(a, m);
      pick[prev] = a <= m ? null : [n, d];
    }
    decisions[i] = pick;
  }
  return decisions;
}
// The encoder records interval offsets, then walks them backwards. Since
// every renormalization emits one whole digit, no floating-point coder,
// arbitrary-precision integer or carry loop is required in the browser.
function writeTokens(b, start, decisions) {
  let range = radix * radix,
    prev = 0;
  const table = new Uint16Array(contexts * 512),
    steps = [];
  function write(n, ctx, v) {
    let r = 1;
    for (let i = n - 1; i >= 0; i--) {
      const bit = (v >> i) & 1,
        k = ctx ? 2 * (ctx | r) : 0;
      const cut = k ? Math.floor((range * (table[k] + 1)) / (table[k] + table[k + 1] + 2)) : range >>> 1;
      if (k) table[k + bit]++;
      range = bit ? range - cut : cut;
      if (!range) throw Error('range exhausted');
      const grow = range < radix;
      steps.push([bit ? cut : 0, grow]);
      if (grow) range *= radix;
      r = r * 2 + bit;
    }
  }
  write(16, 0, b.length);
  for (let i = start; i < b.length;) {
    const t = decisions[i][prev];
    write(1, 2 + 2 * prev, Number(!!t));
    if (!t) {
      write(8, kind(b[i - 1]), b[i]);
      prev = 0;
      i++;
    } else {
      const [n, d] = t,
        l = lg(n - 2),
        j = lg(d);
      write(4, sizeContext, l);
      write(l, 0, n - 2);
      write(4, distance(l), j);
      write(j, 0, d);
      i += n;
      prev = 1;
    }
  }
  const digits = [];
  let sum = 0;
  for (let i = steps.length - 1; i >= 0; i--) {
    const [cut, grow] = steps[i];
    if (grow) {
      digits.push(alphabet(sum % radix));
      sum = Math.floor(sum / radix);
    }
    sum += cut;
  }
  if (sum >= radix * radix) throw Error('invalid initial offset');
  digits.push(alphabet(sum % radix), alphabet(Math.floor(sum / radix)));
  return { data: digits.reverse().join(''), table };
}
module.exports = function encode(s, prefix = '') {
  const b = Buffer.from(prefix + s),
    start = Buffer.byteLength(prefix);
  if (b.length > 65535) throw Error('dictionary limit');
  const opts = options(b, start);
  let model = new Uint16Array(contexts * 512),
    best;
  for (let i = 0; i < 4; i++) {
    const out = writeTokens(b, start, select(b, start, opts, model));
    model = out.table;
    if (!best || best.length > out.data.length) best = out.data;
  }
  return best;
};
