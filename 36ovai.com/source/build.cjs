const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  crypto = require('node:crypto');
const { gzipSync } = require('node:zlib');
const encode = require('./assets.cjs');
const { minify } = require('terser');
const { tokenizer } = require('acorn');
const read = (n) => fs.readFileSync(path.join(__dirname, n), 'utf8').replace(/\r\n/g, '\n');
const art = (n) => read('art/' + n + '.svg');
const dir = path.resolve(__dirname, process.argv[2] || 'dist');

function vector(file) {
  const stack = [[]];
  file = file
    .replaceAll(/(\bid="|#)(brand-|dot-bg|t[ocg](?:cut|wash|shine|grain))/g, '$1xj-$2')
    .replace(/\b(\d+\.\d{2})\d{3,}/g, '$1');
  const grammar = /<(\/?)([\w:-]+)([^>]*?)(\/?)>|([^<]+)/g;
  for (const [, slash, name, attrs, end, str] of file.matchAll(grammar)) {
    if (str) {
      if (str.trim()) stack.at(-1).push(str.trim());
      continue;
    }
    if (slash) {
      if (stack.pop()[0] !== name) throw Error('mismatched ' + name);
      continue;
    }
    if (
      !/^(svg|symbol|defs|linearGradient|radialGradient|stop|pattern|clipPath|g|rect|path|use|ellipse|circle|text|tspan)$/.test(
        name,
      )
    )
      throw Error(name);
    const a = {};
    for (const [, k, v] of attrs.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      if (k === 'xmlns' || k === 'style') continue;
      if (k.startsWith('on') || (k === 'href' && !v.startsWith('#xj-'))) throw Error(k);
      a[k] = k === 'class' ? 'xj-' + v : v;
    }
    const parent = stack.at(-1),
      last = parent.at(-1);
    if (
      name === 'path' &&
      Object.keys(a).length === 1 &&
      last?.[0] === 'path' &&
      Object.keys(last[1]).length === 1 &&
      a.d.startsWith('M')
    ) {
      last[1].d += a.d;
      continue;
    }
    if (name === 'path' && parent[0] === 'g' && parent[1].transform === 'translate(-10 102)') {
      const same = parent.slice(2).find((el) => el[1]['stroke-width'] === a['stroke-width']);
      if (same) {
        same[1].d += a.d;
        continue;
      }
    }
    const el = [name, a];
    parent.push(el);
    if (!end) stack.push(el);
  }
  if (stack.length !== 1 || stack[0].length !== 1) throw Error('bad art');
  return stack[0][0];
}
// Keep shorthand and longhand priority intact, including logical aliases
// such as "inset" and "top". Stable sorting by family only interleaves
// independent declarations. Grouping the same families improves LZ matches.
const familyOf = (declaration) => {
  const key = declaration.split(':', 1)[0].replace(/^-(webkit|moz)-/, '');
  if (/^(top|right|bottom|left|inset)/.test(key)) return 'inset';
  if (/^(place|align|justify)/.test(key)) return 'align';
  if (/^(column-gap|row-gap|gap|grid-gap)/.test(key)) return 'gap';
  if (/^(font|line-height)/.test(key)) return 'font';
  return key.split('-',1)[0];
};
const compactRule = (_, body) => {
  const entries = body.split(';');
  if (entries.some(d => !/^[-\w]+:/.test(d)) || /[\\'"]/.test(body)) return _;
  const order = entries.map(d => [familyOf(d),d]);
  order.sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
  return '{' + order.map(t => t[1]).join(';') + '}';
};
const privateVars = 'paper card track ink ink2 muted line jade jade-soft jade-line save-bg save-line cn curve accent soft edge stage rise pad inset gap gutter'.split(' ');
const alias = (match, prefix, k) => {
  const i = privateVars.indexOf(k);
  return i < 0 ? match : prefix + 'k' + String.fromCharCode(97 + i);
};
function css(file) {
  return read(file + '.css')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/:\s+/g, ':')
    .replace(/\s*!important/g, '!important')
    .replace(/\b0\.(\d+)/g, '.$1')
    .replace(/\bwhite\b/g, '#fff')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replaceAll(';}', '}')
    .replace(/\{([^{}]+)\}/g, compactRule)
    .replaceAll('body.xj ', '^')
    .replaceAll('.tokyo-', '~')
    .replaceAll('.xj-', '|')
    .replaceAll('!important', '!')
    .replaceAll('var(--', '?')
    .replace(/(--|\?)([\w-]+)/g,alias);
}
let prefix = '';
const decoder = read('app.js').split('let dictionary')[1].split('function render(')[0];
const verify = vm.runInNewContext('(()=>{let dictionary' + decoder + ';return unpack})()', { TextDecoder }, { timeout: 1500 });
function pack(value) {
  const raw = JSON.stringify(value);
  if (/[+&<]/.test(raw)) throw Error('unexpected asset characters ' + raw.match(/.{0,23}[+&<].{0,23}/g)?.slice(0, 3));
  if (Buffer.byteLength(prefix + raw) > 65535) throw Error('adjust codebook');
  const data = encode(raw, prefix);
  if (!prefix) prefix = raw;
  if (JSON.stringify(verify(data)) !== raw) throw Error('roundtrip');
  return data;
}
async function build() {
  fs.mkdirSync(dir, { recursive: true });
  const defs = vector(art('signets'));
  const passes = ['chatgpt', 'claude', 'gemini'].map((key) => vector(art(key)));
  const icons = JSON.parse(read('art/strokes.json'));
  const source = read('app.js'),
    selectors = [];
  const options = JSON.parse(read('options.json'));
  if (
    typeof options.item !== 'boolean' ||
    typeof options.brand !== 'string' ||
    options.brand.length > 4 ||
    /[<>+&"'\\]/.test(options.brand)
  )
    throw Error('Use a short plain-text wordmark');
  // Substitute validated configuration as literal data at build time. This
  // also allows the selector pool to share method names and the rates URL.
  const configured = source.replace(/\bconfig\.(item|monthly|rate|brand)\b/g, (_, k) => JSON.stringify(options[k]))
    .replace('install(config, ', 'install(');
  const compact = require('./pool.cjs')(configured, selectors);
  const iconAttrs = {
    viewBox: '0 0 24 24',
    width: 20,
    height: 20,
    stroke: 'currentColor',
    fill: 'none',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': true,
  };
  // The V8 storefront uses the geometric marks in signets.svg. The
  // separately licensed legacy sheet stays with its offline test fixture.
  const shared = pack([defs, icons, vector(art('logo')), css('common'), selectors, iconAttrs]);
  const tickets = pack(passes);
  const catalog = pack([css('catalog')]);
  const item = pack([css('item')]);
  const order = pack([css('order')]);
  // Bind frequent browser globals as parameters. Member names such as
  // parent.history are untouched, and file previews still supply their mocks.
  const globals = 'location,window,history,MutationObserver,requestAnimationFrame,setTimeout,clearTimeout,Math';
  // Combine adjacent lexical declarations before minification, keeping literal text intact.
  let program = compact.replace('orderPack) {', 'orderPack,' + globals + ') {');
  for (const t of [...tokenizer(program, {ecmaVersion:2022})].reverse()) {
    if (t.type.label === 'const') program = program.slice(0, t.start) + 'let' + program.slice(t.end);
  }
  const res = await minify('(' + program + ')(x,y,t,u,v,' + globals + ');', {
    ecma: 2020,
    compress: { passes: 3, arrows: true, conditionals: true, comparisons: false, loops: false, if_return: true },
    // The editor limits UTF-16 code units. Use single BMP identifiers for
    // local variables instead of two-letter ones after the ASCII alphabet.
    mangle: {
      nth_identifier: {
        get(i) {
          return 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$'[i] || String.fromCharCode(0x4e00 + i);
        },
      },
    },
    format: { comments: false },
  });
  if (
    (source.match(/\bfetch\s*\(/g) || []).length !== 1 ||
    options.rate !== 'https://api.frankfurter.dev/v2/rate/USD/CNY' ||
    !source.includes('fetch(config.rate,') ||
    !source.includes('frame.src = url;')
  )
    throw Error('Expected storefront navigation and FX reference read');
  const js = await require('./compact.cjs')(res.code);
  const banner = ';/* kiki AI v8.2 */';
  const code =
    banner +
    '\n' +
    js.replace(
      '(x,y,t,u,v,',
      () =>
        '("' + shared + '","' + catalog + '","' + item + '","' + tickets + '","' + order + '",',
    );

  if (code !== code.normalize('NFC') || /\$['`]/.test(code)) throw Error('unsafe string transport');
  if (
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|document\.cookie|setInterval|location\.href|window\.open|\bsubmit\s*\(/.test(
      code,
    )
  )
    throw Error('Unexpected operation in output');
  const exceptions = code.match(/.{0,30}[+&<].{0,30}/g);
  if (code.includes('(x,y,t,u,v,') || code.length < shared.length) throw Error('loader');
  if (exceptions) throw Error('Unexpected punctuation: ' + exceptions.slice(0, 4));
  new vm.Script(code);
  const info = {
    chars: code.length,
    forbidden: Object.fromEntries(['+', '&', '<'].map((c) => [c, code.split(c).length - 1])),
    bytes: Buffer.byteLength(code),
    gzip: gzipSync(code).length,
    app: js.length,
    banner: banner.length,
    shared: shared.length,
    tickets: tickets.length,
    catalog: catalog.length,
    item: item.length,
    order: order.length,
    sha256: crypto.createHash('sha256').update(code).digest('hex'),
  };
  console.log(info);
  if (code.length > 30000) throw Error('exceeds 30000 characters');
  fs.writeFileSync(path.join(dir, 'tokyo.js'), code);
  fs.writeFileSync(path.join(dir, 'size.json'), JSON.stringify(info, null, 2) + '\n');
}
build().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
