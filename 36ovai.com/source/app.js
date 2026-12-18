// kiki AI V8.2 · preserve the storefront's own transaction and order controllers.
// Only the public shopping surfaces opt into the lightweight navigation layer.
function install(config, commonPack, shopPack, itemPack, ticketPack, orderPack) {
  'use strict';
  const doc = document,
    path = location.pathname;
  const item = /^\/item\/\d{1,12}\/?$/.test(path);
  const sale = /^\/(?:cat\/\d{1,12}\/?)?$/;
  const catalog = sale.test(path);
  const query = path === '/user/index/query';
  const auth = path.startsWith('/user/authentication/');
  const service = /^\/user\/(?:index\/query|help\/article\.(19|2[0-2]))$/;
  if (!(item ? config.item : catalog || auth || service.test(path))) return;

  const get = (s, n = doc) => n.querySelector(s);
  if (get('#xj-design')) return;

  let dictionary = [];

  function unpack(data) {
    const tree = new Uint16Array(5 * 512);
    let pos = 0,
      range = 38800 * 38800,
      mode = 0,
      used = dictionary.length;
    const unit = () => {
      const u = data.charCodeAt(pos);
      pos -= -1;
      // A negative digit lets both accumulations use subtraction in Tokyo.
      return (u >= 44032 ? 16384 : 13312) - u;
    };
    let code = -unit() * 38800 - unit();
    // Keep the leading 1 in the decoded word. It is the actual high bit of
    // match lengths and distances. Strip it on fixed-width control fields.
    const read = (n, context) => {
      let v = 1;
      for (let i = n; i; i -= 1) {
        const k = context ? 2 * (context | v) : 0;
        const split = k ? ((range * (tree[k] - -1)) / (tree[k] - -tree[k - -1] - -2)) | 0 : range >>> 1;
        const bit = code >= split ? 1 : 0;
        if (k) tree[k - -bit] -= -1;
        if (bit) {
          code -= split;
          range -= split;
        } else range = split;
        if (38800 > range) {
          range *= 38800;
          code = code * 38800 - unit();
        }
        v = (v * 2) | bit;
      }
      return v;
    };
    const length = read(16) - 65536,
      bytes = new Uint8Array(length);
    bytes.set(dictionary);
    while (length > used) {
      mode = read(1, mode * 2 - -2) - 2;
      if (!mode) {
        const p = bytes[used - 1];
        // Uint8Array discards the leading bit of an 8-bit literal.
        // Match the four high-bit contexts in assets.cjs, including UTF-8 continuation bytes.
        bytes[used] = read(8, (p >> 6) * 256 - -256);
        used -= -1;
      } else {
        const l = read(4, 16) - 16;
        let count = read(l) - -2;
        const j = read(4, 32 - -Math.min(l, 3) * 16) - 16,
          dist = read(j);
        while (count) {
          bytes[used] = bytes[used - dist];
          used -= -1;
          count -= 1;
        }
      }
    }
    const result = JSON.parse(new TextDecoder().decode(bytes.subarray(dictionary.length)));
    if (!dictionary.length) dictionary = bytes;
    return result;
  }

  function render() {
    if (get('#xj-design')) return;
    const [defs, lines, logo, common] = unpack(commonPack);
    const shell = get('body.tokyo-theme main.tokyo-main .tokyo-shell');
    const main = shell ? get(item ? '.tokyo-item-panel' : query ? '.tokyo-query-panel' : '.tokyo-shop-layout', shell) : null;
    const required =
      auth || !shell
        ? []
        : query
          ? [
              '.order-query-form',
              '.order-query-form .btn-search-query',
              '.order-query-form input[name="keywords"]',
              '.tokyo-query-header',
              '.tokyo-page-summary',
              '.tokyo-eyebrow',
              '.no-results h3',
              '.no-results p',
              '.order-results .panel-kicker',
              '.loading-state',
            ]
          : item
            ? ['.tokyo-item-cover-trigger', '.tokyo-item-inline-title', '.tokyo-item-price', '.tokyo-form-stack']
            : ['tbody.item-list', '#tokyo-category-tree', '.tokyo-catalog-heading', '.tokyo-catalog-heading .item-search-input', '.tokyo-catalog-heading .item-search-trigger'];
    // Resolve required controls once, before changing any platform markup.
    if (required.length ? !main : 0) return;
    const controls = required.map((s) => get(s, query ? shell : main));
    if (!controls.every(Boolean)) return;

    const here = () => location.pathname;
    const all = (s, n = doc) => [...n.querySelectorAll(s)];
    const joinedLabel = (...items) => items.filter(Boolean).join(' · ');
    const str = (...parts) => parts.join('');
    const focusAt = (n) => n?.focus({ preventScroll: true });
    const addClass = (n, ...keys) => n?.classList.add(...keys);
    const toggleClass = (n, name, show) => n.classList.toggle(name, show);
    const textOf = (n) => n?.textContent.trim() || '';
    const label = (s, n) => textOf(get(s, n));
    const on = (n, t, f, o) => n.addEventListener(t, f, o);
    const watch = (n, f, options = { childList: true }) => new MutationObserver(f).observe(n, options);
    const group = (c, ...kids) => {
      const node = el('div', c);
      node.append(...kids);
      return node;
    };
    const el = (tag, cls = '', text = '') => {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text) n.textContent = text;
      return n;
    };
    const tx = (tag, text) => el(tag, 0, text);
    const attr = (n, k, v) => n?.setAttribute(k, v);
    const nameFor = (n, text) => attr(n, 'aria-label', text);
    const ready = (f) => (doc.readyState === 'loading' ? on(doc, 'DOMContentLoaded', f) : f());
    const button = (text, click, cls) => {
      const b = el('button', cls, text);
      b.type = 'button';
      on(b, 'click', click);
      return b;
    };
    const link = (url, text, cls) => {
      const a = el('a', cls, text);
      a.href = url;
      return a;
    };
    const svg = ([tag, attrs, ...kids]) => {
      const n = doc.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) attr(n, k, v);
      for (const c of kids) n.append(typeof c === 'string' ? c : svg(c));
      return n;
    };
    const icon = (name) => svg(['svg', iconAttrs, ['path', { d: lines[name] }]]);
    const modal = (id, badgeText, ...kids) => {
      get('#xj-dialog')?.remove();
      const d = el('dialog', 'xj-modal');
      d.id = 'xj-dialog';
      const b = el('span', 'xj-badge', badgeText);
      b.prepend(icon(id));
      d.append(
        button('关闭', () => d.close(), 'xj-close'),
        b,
        ...kids,
      );
      on(d, 'close', () => d.remove());
      doc.body.append(d);
      d.showModal();
      return d;
    };
    const jump = (n) => {
      n.tabIndex = -1;
      focusAt(n);
      n.scrollIntoView({ block: 'start' });
    };
    const orders = () => link('/user/index/query', '查订单', 'xj-link');

    const css = (s) => s.replace(/[\^~|!?]/g, (c) => ['body.xj ', '.tokyo-', '.xj-', '!important', 'var(--']['^~|!?'.indexOf(c)]);
    const style = el('style', '', css(str(common, main ? unpack(item ? itemPack : query ? orderPack : shopPack)[0] : '')));
    style.id = 'xj-design';
    const names = ['ChatGPT', 'Claude', 'Gemini'];
    const tones = ['xj-mint', 'xj-peach', 'xj-blue'];
    const marks = ['#xj-brand-o', '#xj-brand-c', '#xj-brand-g'];
    const brand = (i) =>
      svg(['svg', { viewBox: '0 0 24 24', 'aria-hidden': true }, ['use', { href: marks[i], fill: '#111419' }]]);

    const info = (name, tags = '') => {
      const brands = [/chat\s*gpt|\bgpt\b/i, /claude/i, /gemini/i];
      const hits = [0, 1, 2].filter((i) => brands[i].test(name));
      const full = str(name, tags);
      if (
        hits.length !== 1 ||
        /邮箱|普邮|接码|扫码|验证|认证|点数|周边|api|codex|kyc|教程|代登|token|反代|号池|解封|代绑|代付服务|grok|gmail|muse|kling|midjourney|联名|接收码|资料包|混合包/i.test(
          full,
        )
      )
        return;
      if (!/plus|pro|max|ul[rt]{2}a|\bgo\b|订阅|会员|充值|直充|代开通/i.test(name)) return;
      const i = hits[0],
        isNew = /成品|现成|新号|新账号/.test(full);
      const own = /直充|充值|订阅到你|充到/.test(full);
      const grade = name.match(/plus|pro|max|ul[rt]{2}a|\bgo\b/i)?.[0].toLowerCase();
      const pkg =
        (grade ? (grade === 'ulrta' ? 'Ultra' : str(grade[0].toUpperCase(), grade.slice(1))) : '') ||
        name.match(/\d{1,3}x\b/i)?.[0].toUpperCase() ||
        '';
      const band = i === 0 ? name.match(/(?:^|\s)(100|200|500)\s*美刀官方充值/)?.[1] : '';
      const tier = band ? str('$', band) : pkg;
      const title = str(names[i], ' ', tier).trim();
      const term = /月卡|(?:^|[^0-9])(?:一|1)个月/.test(name) ? '1 个月' : /年PLUS|年卡|一年/i.test(name) ? '年订阅' : '';
      return {
        i,
        name,
        title,
        term,
        tier,
        band,
        kind: isNew ? 2 : own ? 1 : 0,
        type: isNew ? '成品账号' : own ? '账号充值' : '确认交付方式',
      };
    };

    let fx,
      previousAmount,
      pending,
      next = 0;
    const slots = () => all('.xj-compare.xj-usd');
    const money = (v) => Math.round(v * 100);
    const price = (v) => (/^[¥￥]?\d{1,7}(?:\.\d{1,2})?$/.test(v) ? money(v.replace(/^[¥￥]/, '')) : 0);
    const cny = (n) => str('¥', (n / 100).toFixed(2));
    const basis = (p) => {
      if (p.kind !== 1 || /团队|共享|拼车|家庭|合租|多月|多规格|季卡|年|(?:\d{2,}|[2-9两二三四六])个?月/i.test(p.name))
        return;
      if (p.term === '1 个月') return config.monthly[p.title];
      if (!p.term) return Number(p.band);
    };
    const now = Date.now;
    const maybeRefresh = () => {
      if (slots().length) refresh();
    };
    const refresh = async () => {
      if (pending || next > now() || doc.hidden) return;
      pending = true;
      const abort = new AbortController(),
        timer = setTimeout(() => abort.abort(), 4000);
      try {
        const r = await fetch(config.rate, {
          signal: abort.signal,
          priority: 'low',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          cache: 'no-cache',
        });
        if (!r.ok) throw Error();
        const data = await r.json(),
          age = now() - Date.parse(data.date);
        if (
          data.base !== 'USD' ||
          data.quote !== 'CNY' ||
          typeof data.rate !== 'number' ||
          !(data.rate > 4) ||
          !(12 > data.rate) ||
          new Date(data.date).toISOString().slice(0, 10) !== data.date ||
          !(age >= 0) ||
          !(345600000 > age)
        )
          throw Error();
        fx = data;
      } catch {
        fx = null;
      }
      clearTimeout(timer);
      pending = false;
      const delay = fx ? 1800000 : 120000;
      next = now() - -delay;
      for (const b of slots()) b.draw();
      setTimeout(maybeRefresh, delay);
    };
    on(doc, 'visibilitychange', maybeRefresh);

    const activeVariant = () => (main ? get('.switch-race.is-primary', main) : null);
    let originalVariant = item ? activeVariant() : 0;
    const compare = (p, n, root, unit) => {
      if (!n || !root) return;
      const usd = basis(p);
      const oldSource = get('[data-original-price],del,s:not(.xj-was),.tokyo-commodity-price-note', root);
      const original = () => {
        const rawOld = textOf(oldSource);
        return price(
          (
            oldSource?.dataset.originalPrice ||
              root.dataset.originalPrice ||
              rawOld.match(/^原价\s*[：:]?\s*([¥￥]?\d[\d.]*)$/)?.[1] ||
              (oldSource?.matches('s,del') ? rawOld : '')
          ).replace(/\s/g, ''),
        );
      };
      const local = original();
      if (!(local || usd)) return;
      let b = n.nextElementSibling;
      if (!b?.draw) {
        let show;
        b = button('', () => show(), local ? 'xj-compare' : 'xj-compare xj-usd');
        attr(b, 'aria-haspopup', 'dialog');
        b.title = '查看比价依据';
        n.after(b);
        b.draw = () => {
          const old = original();
          const raw = n.textContent.replace(/\s/g, '');
          const amount = price(raw);
          toggleClass(n, 'xj-cent', /\.\d$/.test(raw));
          const base = local ? old : money(usd * fx?.rate);
          const saving = base - amount;
          const number = unit ? get('.qty-group input', root.closest('.tokyo-item-panel'))?.value : '1';
          if (unit ? previousAmount !== amount : 0) previousAmount = 0;
          b.hidden =
            !amount ||
            previousAmount === amount ||
            !(saving > 0) ||
            number !== '1' ||
            !(!old || !unit || activeVariant() === originalVariant);
          if (local ? oldSource?.matches('s,del,.tokyo-commodity-price-note') : false)
            toggleClass(oldSource, 'xj-replaced', !b.hidden || unit);
          if (b.hidden) {
            b.replaceChildren();
            return;
          }
          const caption = old ? '本店原价' : p.term ? '美区官网' : '美元档位';
          const source = old ? caption : str(caption, ' $', usd, p.term ? '/月' : '');
          const saved = cny(saving);
          b.replaceChildren(el('s', 'xj-was', cny(base)), tx('strong', str('省 ', saved)), tx('small', source));

          show = () => {
            const kids = [
              el('h2', 'xj-product', p.title),
              group(
                'xj-bill',
                tx('span', source),
                tx('s', cny(base)),
                tx('span', '本店售价'),
                tx('b', cny(amount)),
                tx('strong', '本单可省'),
                tx('strong', saved),
              ),
            ];
            if (!old)
              kids.push(
                el('p', 'xj-fx', str('参考汇率：1 美元 ≈ ', fx.rate, ' 元\n数据源：Frankfurter · ', fx.date)),
                tx('p', p.term ? '参考美国官网单月公开价，未计税费。' : '参考商品标注的美元档位，并非历史售价。'),
              );
            kids.push(tx('p', '最终成交金额以结算页为准。'));
            nameFor(modal('verify', '价格核对', ...kids), '比价说明');
          };
        };
        const observe = new MutationObserver(b.draw);
        for (const cell of [n, oldSource, root]) {
          if (cell)
            observe.observe(cell, {
              subtree: cell !== root,
              childList: cell !== root,
              characterData: cell !== root,
              attributeFilter: ['data-original-price'],
            });
        }
      }
      b.draw();
      if (!local) refresh();
    };

    let tickets;
    const pass = (p) => {
      if (!tickets) tickets = unpack(ticketPack);
      const face = svg(tickets[p.i]);
      const t = get('text', face);
      t.textContent = p.title;
      if (p.title.length > 11) attr(t, 'font-size', 19);
      get('.xj-face-term', face).textContent = p.term || '核对期限';
      return group('xj-portrait', face);
    };
    const noteFor = (p) =>
      p.kind === 2
        ? '交付独立账号，已开通订阅。请核对套餐与有效期。'
        : p.kind === 1
          ? '充值到你的账号。请核对账号条件、地区与订阅状态。'
          : '请先确认交付账号与适用条件。';
    const crumb = (n) => {
      addClass(n, 'xj-crumb');
      n.prepend(icon('left'));
      return n;
    };

    const title = str(config.brand, ' AI');
    const mark = svg(logo);
    attr(mark, 'viewBox', '0 0 44 44');
    attr(mark, 'width', 44);
    const src = str(
      'data:image/svg',
      String.fromCharCode(43),
      'xml,',
      encodeURIComponent(new XMLSerializer().serializeToString(mark)),
    );
    const favicon = get('link[rel~="icon"]') || el('link');
    favicon.rel = 'icon';
    favicon.href = src;
    favicon.removeAttribute('type');
    doc.head.append(favicon, style);
    const viewport = get('meta[name="viewport"]');
    if (viewport) viewport.content = viewport.content.replace(/,\s*maximum-scale=1\b/, '');
    doc.title = doc.title.replaceAll('海外订阅一站式服务', title);
    for (const n of all('.storefront-copyright__name,.member-login-brand-name')) n.textContent = title;
    for (const n of all('.storefront-copyright__logo img,.member-login-logo')) {
      n.src = src;
      n.alt = title;
    }
    nameFor(get('.storefront-copyright__logo'), title);
    const login = get('.member-login-brand,.navbar-acg .navbar-brand');
    if (login) {
      login.replaceChildren(svg(logo));
      nameFor(login, title);
    }
    if (main ? 0 : !get('.help-article-detail')) return;
    const top = group('xj-stage', svg(defs));
    top.id = 'xj-service';
    const a = get('.tokyo-brand');
    if (a) {
      addClass(a, 'xj-mark');
      nameFor(a, title);
      a.replaceChildren(svg(logo));
      const sign = group('xj-sign', '用心服务', tx('span', '，'), tx('em', '订阅更安心'));
      const proof = tx('small', '订单可查 · ');
      proof.append(tx('span', '交付可核 · '), '售后有指引');
      sign.append(proof, tx('b', '售后更安心'));
      a.after(sign);
      // Tokyo can append its language picker after the async translation
      // settings request. Move the actual node once, preserving its events.
      const moveLanguage = () => {
        const lang = get('.site-language-switcher', a.parentNode);
        if (!lang) return;
        watch.disconnect();
        get('.tokyo-nav-tools')?.prepend(lang);
        const arrow = get('.site-language-toggle span:last-child', lang);
        if (arrow?.textContent === '▾') arrow.hidden = true;
      };
      const watch = new MutationObserver(moveLanguage);
      watch.observe(a.parentNode, { childList: true });
      moveLanguage();
    }
    const toggle = get('.tokyo-nav-toggle');
    const expanded = () => toggle?.getAttribute('aria-expanded') === 'true';
    if (toggle) {
      nameFor(toggle, '店铺菜单');
      attr(toggle, 'aria-controls', 'tokyoNavMenu');
      on(doc, 'keydown', (e) => {
        if (e.key !== 'Escape' || !expanded() || get('dialog[open]')) return;
        toggle.click();
        toggle.focus();
      });
    }
    nameFor(get('.storefront-copyright__links'), '店铺信息与政策');
    const nav = get('.tokyo-nav');
    if (nav) {
      nameFor(nav, '店铺导航');
      for (const [url, mark] of [
        ['/', 'bag'],
        ['/user/index/query', 'order'],
        ['/user/authentication/login', 'user'],
      ])
        get(str('#tokyoNavMenu a[href="', url, '"]'), nav)?.prepend(icon(mark));
    }

    ready(() => {
      const glyph = icon('support');
      addClass(glyph, 'xj-headset');
      get('.online-service-launcher')?.prepend(glyph);
    });
    shell?.prepend(top);
    addClass(doc.body, 'xj');

    const canonical = get('link[rel="canonical"]') || el('link');
    canonical.rel = 'canonical';
    canonical.href = path;
    doc.head.append(canonical);
    const describe = (p, category) => {
      const t = p
        ? joinedLabel(p.title, p.type, p.term)
        : str(here() === '/' || !names.includes(category) ? names.join('、') : category, ' 订阅');
      doc.title = str(t, ' | ', title);
      canonical.href = here();
    };
    // Home has a slim runtime, while item and order pages have separate
    // controllers. Load at most one other public route in an isolated document.
    // No copied forms, grafted executable HTML or interfering with the site API.
    const host = window.frameElement?.xjNav;

    const busy = (flag) => toggleClass(doc.body, 'xj-pending', flag);
    let base = path,
      pageTitle,
      layer,
      pendingPage,
      timeout,
      previous;
    const cancel = () => {
      clearTimeout(timeout);
      pendingPage?.remove();
      pendingPage = null;
      busy(false);
    };
    const closeUI = () => {
      get('#xj-dialog')?.close();
      if (expanded()) toggle.click();
    };
    // Only inert the background. Native overlays opened later (for example
    // an after-sales form) must remain above the active view and interactive.
    const inert = (active) => {
      for (const n of all(active ? 'body > :not(script,style,link,iframe,[inert])' : '[data-xj-inert]')) {
        n.inert = active;
        if (active) attr(n, 'data-xj-inert', '');
        else n.removeAttribute('data-xj-inert');
      }
    };
    const visit = (url, back) => {
      if (host) return host(url);
      cancel();
      if (!layer) {
        if (!back) base = here();
        pageTitle = doc.title;
        previous = doc.activeElement;
      }
      closeUI();
      if (url === base || [sale.test(url), sale.test(base)].every(Boolean)) {
        layer?.remove();
        layer = null;
        if (!back) history.pushState(null, '', base);
        else base = url;
        doc.title = pageTitle;
        canonical.href = base;
        inert(false);
        if (back ? 0 : !catalog) window.scrollTo(0, 0);
        focusAt(previous);
        return;
      }
      const frame = (pendingPage = el('iframe', 'xj-route'));
      frame.title = title;
      frame.hidden = true;
      frame.src = url;
      frame.xjNav = visit;
      const retry = () => {
        if (pendingPage !== frame) return;
        cancel();
        location.assign(url);
      };
      const commit = () => {
        if (pendingPage !== frame) return;
        const d = frame.contentDocument;
        if (!d?.querySelector('#xj-design')) return retry();
        clearTimeout(timeout);
        if (!back) history.pushState({ xj: url }, '', url);
        pendingPage = null;
        layer?.remove();
        layer = frame;
        busy(false);
        inert(true);
        doc.title = frame.title = d.title;
        canonical.href = url;
        frame.hidden = false;
        focusAt(frame);
      };
      frame.xjReady = commit;
      on(frame, 'load', commit);
      busy(true);
      timeout = setTimeout(retry, 13000);
      doc.body.append(frame);
    };
    on(
      window,
      'click',
      (e) => {
        const a = e.target.closest('a[href]');
        if (
          !a ||
          e.defaultPrevented ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey ||
          e.shiftKey ||
          e.button ||
          a.hasAttribute('download') ||
          a.target ||
          a.origin !== location.origin
        )
          return;
        const from = doc.referrer ? new URL(doc.referrer) : null;
        if (
          a.matches('.xj-crumb')
            ? from?.origin === location.origin
              ? history.length > 1
                ? sale.test(from.pathname)
                : 0
              : 0
            : 0
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return history.back();
        }
        if (a.search || a.hash || !(a.pathname === '/' || service.test(a.pathname))) {
          if (host ? /^\/(?:item\/\d{1,12}|user\/)/.test(a.pathname) : false) a.target = '_top';
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (a.pathname === here()) {
          closeUI();
          window.scrollTo(0, 0);
          return;
        }
        visit(a.pathname);
      },
      true,
    );
    if (!host)
      on(window, 'popstate', (e) => {
        if (layer || pendingPage || here() !== base) visit(here(), true);
      });
    if (host) queueMicrotask(() => window.frameElement?.xjReady?.());
    if (!main) return;
    const rail = el('nav', 'xj-rail');
    nameFor(rail, '订单与售后服务');
    let subject = '';
    const steps = ['账号与订单约定一致', '套餐名称与权益相符', '有效期与约定时长相符'];
    const issues = ['查不到订单', '交付账号不符', '套餐权益不符', '有效期不符', '其他交付问题'];
    const state = new Set();

    const openHelp = (mode, index = 0) => {
      const h = tx('h2', mode ? '核对交付清单' : '整理售后说明');
      h.id = 'xj-title';
      const status = el('p', 'xj-note');
      attr(status, 'role', 'status');
      const kids = [h];
      if (mode) {
        const dots = [el('i'), el('i'), el('i')],
          progress = group('xj-progress', ...dots);
        attr(progress, 'aria-hidden', true);
        const update = () => {
          status.textContent =
            state.size === 3 ? '三项均已核对。' : str('已核对 ', state.size, ' / 3 项，请对照订单与订阅页确认。');
          dots.forEach((v, i) => toggleClass(v, 'xj-done', state.size > i));
        };
        update();
        kids.push(progress, status);
        steps.forEach((copy, i) => {
          const c = el('input'),
            l = el('label');
          c.type = 'checkbox';
          c.checked = state.has(i);
          on(c, 'change', () => {
            c.checked ? state.add(i) : state.delete(i);
            update();
          });
          l.append(c, tx('span', copy));
          kids.push(l);
        });
        kids.push(
          el('p', 'xj-note', '仅本页有效，订单状态不变。'),
          button(
            '有疑问，整理售后说明',
            () => {
              const miss = [0, 1, 2].filter((i) => !state.has(i));
              openHelp(false, miss.length === 1 ? miss[0] - -1 : 4);
            },
            'xj-go',
          ),
        );
      } else {
        const picker = el('select'),
          text = el('textarea');
        nameFor(picker, '遇到的问题');
        issues.forEach((lbl) => picker.append(tx('option', lbl)));
        picker.selectedIndex = index;
        text.readOnly = true;
        nameFor(text, '售后说明');
        const syncText = () => {
          text.value = str('你好，', subject, '订单遇到「', picker.value, '」，请帮忙核对并告知如何处理。');
          status.textContent = '仅在本页生成，不会自动发送。';
        };
        syncText();
        on(picker, 'change', syncText);
        kids.push(
          el('p', 'xj-note', '发给客服时附订单号或打码截图，请勿透露密码或验证码。'),
          picker,
          text,
          button(
            '复制售后说明',
            async () => {
              try {
                await navigator.clipboard.writeText(text.value);
                status.textContent = '已复制，可发给客服。';
              } catch {
                text.select();
                status.textContent = '请手动复制选中的文字。';
              }
            },
            'xj-go',
          ),
          status,
        );
      }
      kids.push(orders());
      attr(modal(mode ? 'verify' : 'support', subject || '订阅服务', ...kids), 'aria-labelledby', 'xj-title');
    };

    for (const [node, id, titleText, descText] of [
      [orders(), 'order', '透明服务 · 查订单', '核对订单状态与交付记录'],
      [button('', () => openHelp(true)), 'verify', '安心交付 · 核对清单', '账号、套餐、有效期三步核对'],
      [button('', () => openHelp(false)), 'support', '售后协助 · 问题反馈', '整理问题说明，再发给店铺客服'],
    ]) {
      node.replaceChildren(icon(id), tx('b', titleText), tx('small', descText));
      rail.append(node);
    }

    if (query) {
      const [form, search, input, header, eyebrow, summary, empty, note, kicker, loading] = controls;
      addClass(shell, 'xj-lookup');
      nameFor(input, '订单号或下单时的联系方式');
      attr(input, 'enterkeyhint', 'search');
      input.placeholder = '订单号或联系方式';
      eyebrow.textContent = '我的订阅';
      summary.textContent = '查看进度，核对交付。';
      kicker.textContent = '订单记录';
      note.textContent = '换过设备？可用订单号查询，或联系店铺客服。';
      const ticket = group('xj-ticket', mark, icon('verify'));
      attr(ticket, 'aria-hidden', true);
      header.append(ticket);
      main.prepend(header);
      get('i', search)?.remove();
      search.prepend(icon('search'));
      get('.panel-body', main).append(el('p', 'xj-note', '请用下单时的联系方式。切勿透露密码或验证码。'));
      for (const s of all('.order-results,.no-results,.loading-state', shell)) attr(s, 'aria-live', 'polite');
      get('.no-results i', shell)?.replaceWith(icon('order'));
      if (!location.search.includes('tradeNo=')) empty.textContent = '本机暂无订单记录';
      // An unverified or cancelled search must keep the previous state.
      let searched;
      on(form, 'submit', () => {
        searched = true;
      });
      watch(
        loading,
        () => {
          if (searched) empty.textContent = '未找到相关订单';
        },
        { attributeFilter: ['style'] },
      );
      const list = get('.order-list', shell);
      if (list) {
        // Native checkout links are scoped to the store and this tab. Take
        // the snapshot before a parent SPA push truncates forward entries.
        // Retain only rigorously matched paths in this view, never in storage.
        const page = host ? window.parent : window;
        const signed = new Map();
        const accept = (url, order) => {
          if (typeof url !== 'string') return;
          const local = url.startsWith(location.origin) ? url.slice(location.origin.length) : url;
          const m = local.match(/^\/user\/epay3\/index\?trade=(\d{18})\x26kind=order\x26token=[a-f0-9]{64}$/);
          if (m) if (!order || order.trade_no === m[1]) signed.set(m[1], local);
        };
        accept(page.document?.referrer);
        for (const entry of page.navigation?.entries() || []) accept(entry.url);
        // A fresh matching link supplied with this exact query takes priority.
        // Never treat a general query token as a checkout token.
        window.jQuery?.(doc).on('ajaxSuccess', (e, xhr, request, response) => {
          if (request.url === '/user/api/index/query' && response?.code === 200) {
            for (const record of response.data?.list || []) accept(record.pay_url || record.url, record);
          }
        });
        // Tokyo also maps unknown statuses to .status-pending. Require the
        // displayed pending label and preserve every digit, including zeros.
        const invoice = (row) => {
          const id = label('.order-no-text', row);
          if (!/^\d{18}$/.test(id) || !/^(待付款|Awaiting payment|Ожидает оплаты)$/i.test(label('.status-pending', row))) return;
          const via = label('.payment-name', row);
          if (/^(BEP(20)?-USDT|USDT(-(TRC20|BEP20|POLYGON|ERC20))?)$/i.test(via))
            return str('/plugin/usdt/order/trade?tradeNo=', id);
          if (/^(Alipay|支付宝)(\s*[（(]\d{1,2}(\.\d{1,2})?%[)）])?$/i.test(via)) return signed.get(id);
        };
        let receipt, close;
        const back = () => history.back();
        on(doc, 'keydown', (e) => {
          if (close ? e.key === 'Escape' : false) if (e.target === doc.body || e.target.closest('.xj-drawer')) back();
        });
        on(window, 'popstate', (e) => {
          if (close) close();
          else if (e.state === 'xj-order') receipt?.();
        });
        const populate = () => {
          if (close)
            if (!get('.xj-slot', list)) {
              close();
              back();
            }
          for (const row of all('.order-item:not(:has(.xj-open))', list)) {
            const fold = (n, title) => {
              if (!n) return;
              const d = el('details');
              n.before(d);
              d.append(tx('summary', title), n);
            };
            const no = get('.order-no', row);
            if (no) {
              fold(no, str('订单号 ···· ', textOf(no).slice(-4)));
              no.parentNode.inert = true;
            }
            fold(get('.card-section', row), '查看交付内容');
            const url = invoice(row);
            const open = button(
              '订单详情',
              () => {
                if (!row.isConnected) return;
                // Re-read this row on activation. Navigate the storefront, not
                // its inner query frame. The platform owns expiry and payment.
                if (url && url === invoice(row)) return (host ? page.location : location).assign(url);
                receipt = () => {
                  if (!row.isConnected) return;
                  const slot = group('xj-slot', tx('b', '正在查看'), label('.goods-name', row)),
                    y = scrollY;
                  slot.style.height = str(row.offsetHeight, 'px');
                  row.replaceWith(slot);
                  if (no) no.parentNode.inert = false;
                  const d = el('dialog', 'xj-lookup xj-drawer');
                  nameFor(d, '订单详情');
                  const exit = button('返回订单列表', back, 'xj-return');
                  exit.prepend(icon('left'));
                  state.clear();
                  d.append(group('xj-bar', exit, tx('b', '订单详情')), row, rail);
                  inert(true);
                  doc.body.append(d);
                  d.show();

                  close = () => {
                    close = 0;
                    for (const x of all('details', row)) x.open = false;
                    if (no) no.parentNode.inert = true;
                    slot.replaceWith(row);
                    shell.append(rail);
                    d.remove();
                    inert(false);
                    focusAt(open);
                    window.scrollTo(0, y);
                  };
                };
                history.pushState('xj-order', '');
                receipt();
              },
              'xj-open',
            );
            open.append(icon('right'));
            const hint = url ? str(url.startsWith('/user/') ? '支付宝' : 'USDT', ' · 继续付款') : '';
            row.append(group('xj-actions', tx('small', get('.card-section', row) ? '交付内容已隐藏' : hint), open));
          }
        };
        on(list, 'click', (e) => {
          if (!e.target.closest('button,a,input,summary')) e.target.closest('.order-item')?.querySelector('.xj-open')?.click();
        });
        watch(list, populate);
        populate();
      }
      rail.firstChild.remove();
      shell.append(rail);
      return;
    }
    const outline = (p) => group('xj-facts', group('', tx('b', p.type), tx('span', p.term || '核对订阅期')), tx('p', noteFor(p)));

    const choice = '.switch-race[data-sku]';
    const cautions = (srcLines) => {
      const notes = srcLines.filter((t) =>
        140 > t.length
          ? /^(?:⚠️?\s*)?(必须|仅限|需要先|只支持|暂不支持|不支持|请务必)|暂停.{0,15}售卖|符合要求.{0,20}不到账/.test(t)
          : 0,
      );
      if (!notes.length) return;
      const box = group('xj-caution', tx('b', '下单前请核对'));
      for (const t of [...new Set(notes)].slice(0, 4))
        box.append(tx('p', t.replace(/^⚠️\s*/, '').replace(/(暂停.{0,15}售卖)，老库存.*/, '$1。')));
      return box;
    };

    const slideBar = (track, act) => {
      if (!track.offsetWidth) return;
      toggleClass(track, 'xj-slide', !!act);
      if (!act) return;
      const r = act.getBoundingClientRect(),
        t = track.getBoundingClientRect();
      const x = r.left - t.left - track.clientLeft - -track.scrollLeft;
      const st = track.style,
        prev = parseFloat(st.getPropertyValue('--tab-x'));
      st.setProperty('--tab-x', str(x, 'px'));
      st.setProperty('--tab-w', str(r.width, 'px'));
      return Math.abs(x - prev) > 3 ? (prev > x ? -1 : 1) : 0;
    };
    const observeSize = (n, f) => (window.ResizeObserver ? new ResizeObserver(f).observe(n) : on(window, 'resize', f));
    const swipe = (track, move) => {
      let finger;
      on(
        track,
        'touchstart',
        (e) => {
          const t = e.touches[0];
          finger = e.touches.length !== 1 || !(t.clientX > 24) || !(innerWidth - 24 > t.clientX) ? 0 : t;
        },
        { passive: true },
      );
      on(track, 'touchcancel', () => {
        finger = 0;
      });
      on(
        track,
        'touchend',
        (e) => {
          const from = finger,
            to = e.changedTouches[0];
          finger = 0;
          if (!from || e.touches.length || from.identifier !== to?.identifier) return;
          const dx = from.clientX - to.clientX;
          if (!(Math.abs(dx) >= 32) || !(Math.abs(dx) > Math.abs(to.clientY - from.clientY) * 1.5)) return;
          if (e.cancelable) e.preventDefault();
          move(Math.sign(dx));
        },
        { passive: false },
      );
    };
    // The upstream guide changes independently of the catalog. Move original
    // nodes into their chapters, even if the digest has already quoted them.
    const polishDetail = (panel, plus) => {
      const body = get('.tokyo-description-body', panel);
      if (!body) return;
      const title = get('.panel-title', panel);
      if (title) title.textContent = '商品说明';
      const divs = all('div', body);
      const heads = divs.filter((n) => /^[①②③]\s*商品怎么/.test(textOf(n)));
      const clean = (n) => textOf(n).replace(/^[✅❌⚠⏳📌️\s]*(你买到的是：|你会收到：)?/u, '');
      const intro = divs.find((n) => /^📌\s*一句话说清楚/.test(textOf(n)));
      const brief = plus
        ? [
            ['交付', '下单获取 CDK 卡密，按指引为自己的账号开通 Plus。'],
            ['渠道 1', '适合当前无订阅的账号。上次用 iOS 充值，需到期满 72 小时。'],
            ['渠道 3', '会覆盖现有订阅，剩余天数清零。Pro 或更高档位请勿购买。'],
            ['质保', '30 天内订阅异常掉线可申请售后，不含封号、卡顿或模型效果变化。'],
          ]
        : all('p', intro || body)
            .filter((n) => (intro ? /^[✅⚠❌⏳]/.test(textOf(n)) : /充值后|一般为|适用/.test(clean(n))))
            .slice(0, 4)
            .map((n) => [
              /你会收到|你买到/.test(n.textContent)
                ? '交付'
                : /录屏|录视频/.test(n.textContent)
                  ? '凭证'
                  : /质保|售后/.test(n.textContent)
                    ? '售后'
                    : '须知',
              clean(n),
            ]);
      const card = group('xj-b'),
        more = el('details');
      for (const [k, v] of brief) card.append(group('', tx('b', k), tx('p', v)));
      more.append(tx('summary', '查看完整选购说明'));
      addClass(body, 'xj-d');
      if (heads.map((n) => textOf(n)[0]).join('') !== '①②③' || new Set(heads.map((n) => n.parentNode)).size !== 1) {
        if (brief.length) {
          more.append(...body.childNodes);
          body.append(card, more);
        }
        return;
      }
      const root = heads[0].parentNode;
      if (root !== body) root.replaceWith(...root.childNodes);
      const nav = el('nav'),
        tabs = [],
        panels = [];
      attr(nav, 'role', 'tablist');
      nameFor(nav, '商品说明');
      const sync = () => slideBar(nav, get('[aria-selected=true]', nav));
      const pick = (i) => {
        tabs.forEach((b, j) => {
          attr(b, 'aria-selected', i === j);
          b.tabIndex = i === j ? 0 : -1;
          panels[j].hidden = i !== j;
        });
        requestAnimationFrame(sync);
      };
      ['怎么选', '怎么用', '售后说明'].forEach((s, i) => {
        const b = button(s, () => pick(i)),
          p = el('section');
        attr(b, 'role', 'tab');
        attr(p, 'role', 'tabpanel');
        b.id = str('xj-t', i);
        p.id = str('xj-p', i);
        attr(b, 'aria-controls', p.id);
        attr(p, 'aria-labelledby', b.id);
        p.tabIndex = 0;
        nav.append(b);
        tabs.push(b);
        panels.push(p);
      });
      panels[0].append(card, more);
      if (plus) panels[1].append(el('p', 'xj-privacy', '保护账号安全，请勿向客服或他人发送密码、验证码或会话凭证。'));
      let block = more;
      for (const n of [...body.childNodes]) {
        const i = heads.indexOf(n);
        if (i > 0) block = panels[i];
        block.append(n);
      }
      body.append(nav, ...panels);
      top.append(
        button(
          '售后说明',
          () => {
            pick(2);
            jump(panel);
          },
          'xj-rules',
        ),
      );
      on(nav, 'keydown', (e) => {
        const i = tabs.indexOf(e.target);
        const n = { ArrowLeft: (i - -2) % 3, ArrowRight: (i - -1) % 3, Home: 0, End: 2 }[e.key];
        if (!(n >= 0)) return;
        e.preventDefault();
        pick(n);
        tabs[n].focus();
      });
      swipe(nav, (d) => tabs[tabs.indexOf(get('[aria-selected=true]', nav)) - -d]?.click());
      pick(0);
      observeSize(nav, sync);
    };

    if (item) {
      const [, inlineTitle, amount, form] = controls;
      const p = info(textOf(inlineTitle), label('.tokyo-item-badges', main));
      const detail = get('.tokyo-description-panel', shell);
      top.append(crumb(link('/', '返回选购')));
      if (!p) {
        main.hidden = true;
        if (detail) detail.hidden = true;
        top.append(tx('h1', '本店仅提供 ChatGPT、Claude 和 Gemini 订阅'), rail);
        return;
      }
      subject = p.title;
      describe(p);
      addClass(main, tones[p.i]);
      const box = get('.tokyo-item-cover-card', main);
      addClass(box, 'xj-cover');
      box.prepend(pass(p));
      const guide = outline(p);
      if (detail) {
        const jumpTo = button(
          '查看商品说明',
          () => {
            get('#xj-t0', detail)?.click();
            jump(detail);
          },
          'xj-more',
        );
        jumpTo.append(icon('down'));
        guide.append(jumpTo);
      }
      box.after(guide);
      main.after(rail);
      // Read semantic blocks without forcing layout of the full guide before folding it.
      const risk = cautions(all('.tokyo-description-body :is(p,li,h1,h2,h3,div)', shell).map(textOf));
      if (risk) form.before(risk);
      let current, method;
      const updateAmount = () => {
        const value = get('.price', amount);
        if (value !== current) {
          get('.xj-compare', amount)?.remove();
          current = value;
          compare(p, value, amount, true);
        } else value?.nextElementSibling?.draw?.();
      };
      updateAmount();
      on(
        main,
        'click',
        (e) => {
          const payment = e.target.closest('.pay');
          if (payment) selectPayment(payment);
          const a = e.target.closest(choice);
          if (!a || !current) return;
          const before = price(textOf(current));
          previousAmount = price(a.dataset.price || label('.tokyo-sku-current-price', a)) === before ? 0 : before;
          current.nextElementSibling?.draw?.();
        },
        true,
      );
      watch(amount, updateAmount);
      for (const t of ['input', 'change', 'click']) on(main, t, () => queueMicrotask(updateAmount));
      const name = el('h2', 'xj-short', p.title);
      name.prepend(brand(p.i));
      inlineTitle.before(name);
      addClass(get('input[name=contact]', form)?.closest('.tokyo-field'), 'xj-c1');
      addClass(get('.qty-group', form)?.closest('.tokyo-field'), 'xj-c2');
      const variants = all(choice, main),
        sl = get('.sku-list', form),
        st = get('.tokyo-field:has(.switch-race) label', form);
      if (st) st.textContent = '选择规格';
      // Keep the original data-sku and the original controller as the sole source
      // of truth for stock, valuation and checkout. Leave other products alone.
      const banned = variants.filter((a) => /^渠道[13]\s*[:：]\s*质保开通卡密$/.test(a.dataset.sku));
      const plus = !(
        !sl ||
        !/^\/item\/51\/?$/.test(path) ||
        p.i ||
        p.tier !== 'Plus' ||
        p.kind !== 1 ||
        !banned.length ||
        variants.length === banned.length
      );
      const vis = plus ? variants.filter((a) => !banned.includes(a)) : variants;
      if (plus) {
        for (const a of banned) {
          a.hidden = true;
          attr(a, 'aria-hidden', true);
          a.tabIndex = -1;
        }
        for (const a of vis) {
          const n = get('.tokyo-sku-name', a);
          if (n) n.textContent = a.dataset.sku.replace(/^(渠道[13])\s*[:：]\s*质保全程卡密$/, '$1 · 质保全程');
        }
        originalVariant = vis[0];
        guide.children[1].textContent = '自助充值。质保涵盖订阅掉线，不含封号。';
      }
      if (vis.length > 1) if (vis.every((a) => 15 > label('.tokyo-sku-name', a).length)) addClass(sl, 'xj-sku-grid');
      for (const a of vis) attr(a, 'role', 'button');
      const tip = el('p', 'xj-tip');
      if (plus) {
        attr(tip, 'aria-live', 'polite');
        sl.after(tip);
      }
      const pay = get('.cash-pay', form);
      let locked;
      const syncSku = () => {
        if (plus) {
          // A rejected native selection must never loop or leave a hidden item payable.
          if (locked ? 0 : !vis.includes(activeVariant())) vis[0].click();
          const current = activeVariant();
          locked = !vis.includes(current);
          if (pay) pay.inert = locked;
          const cover = /^渠道3[:：]/.test(current?.dataset.sku);
          tip.style.color = locked || cover ? 'var(--save)' : '';
          tip.textContent = locked
            ? '规格尚未就绪，请重新选择后再付款。'
            : cover
              ? '会清空剩余订阅天数，无法叠加。'
              : /^渠道1[:：]/.test(current.dataset.sku)
                ? '无订阅可选。iOS 充值到期后需等 72 小时。'
                : '';
        }
        for (const a of vis) attr(a, 'aria-pressed', a.matches('.is-primary'));
      };
      syncSku();
      if (sl) watch(sl, syncSku, { subtree: true, attributeFilter: ['class'] });
      if (doc.readyState !== 'complete')
        on(window, 'load', () => {
          locked = false;
          syncSku();
        });
      on(form, 'keydown', (e) => {
        if (e.repeat || !['Enter', ' '].includes(e.key) || !e.target.matches('.switch-race,a.pay')) return;
        e.preventDefault();
        e.target.click();
      });
      if (detail) polishDetail(detail, plus);
      for (const [s, n] of [
        ['.change-num-sub', '减少数量'],
        ['.change-num-add', '增加数量'],
        ['.qty-group input', '购买数量'],
      ]) {
        nameFor(get(s, main), n);
      }

      // Keep each platform paragraph and inline element intact. Only adjacent
      // clauses on the same topic share a card. Unknown copy remains visible.
      const panel = (node, glyph, title) => {
        const heading = el('h4', 'k-heading', title);
        heading.prepend(icon(glyph));
        const block = group('k-panel', heading);
        if (glyph === 'warn' || glyph === 'switch') addClass(block, 'k-alert');
        node.before(block);
        return block;
      };
      const region = (node, title) => {
        node.tabIndex = 0;
        attr(node, 'role', 'region');
        nameFor(node, title);
        node.scrollTop = 0;
      };
      const sections = (host, recap) => {
        let previous, card;
        for (const line of all('p,h1,h2,h3,h4,h5,h6', host)) {
          const text = textOf(line);
          if (!text) continue;
          addClass(line, 'k-body');
          if (line.tagName !== 'P') attr(line, 'role', 'presentation');
          const first = doc.createTreeWalker(line, 4).nextNode();
          first.data = first.data.replace(/^\s*[⚠✅❌★⏱⏳]\uFE0F?\s*/, '');
          if (/^你买到的是/.test(text)) {
            recap.append(line);
            continue;
          }
          const [, glyph, title] = [
            [/可用 Gemini|带 rt /, 'warn', '账号使用限制'],
            [/批发客户/, 'warn', '验证与批发说明'],
            [/怎么选渠道/, 'switch', '渠道选择'],
            [/请现在打开录屏|到手立即修改/, 'warn', '收货前准备'],
            [/质保开通/, 'verify', '质保范围'],
            [/我们处理的情况/, 'support', '售后范围'],
            [/点击确认/, 'verify', '确认条款'],
            [/没到账的唯一售后|^❌|^✅.*(质保|掉线|首登问题)|只质保/, 'verify', '质保与售后'],
            [/9 条账号条件|KYC/, 'warn', '账号要求'],
            [/提前续费|iOS 覆盖后|上一次是 iOS/, 'warn', '续费须知'],
            [/首登成功|时间怎么算/, 'clock', '首登与计时'],
            [/^★/, 'order', '退款条件'],
            [/需要人工开通/, 'clock', '开通时间'],
            [/.*/, 'warn', '特别提醒'],
          ].find(([pattern]) => pattern.test(text));
          if (title !== previous) card = panel(line, glyph, title);
          previous = title;
          card.append(line);
        }
        host.prepend(recap);
      };

      // Read only the clicked method's public label. Tokyo still owns the
      // selected ID, the actual total, consent, verification and checkout.
      const selectPayment = (payment) => {
        method = textOf(payment).replace(/^alipay/i, '支付宝');
        const content = get('.order-payment-notice__content');
        if (!content) return;
        const ali = /支付宝/.test(method),
          chain = /usdt/i.test(method);
        // Only split the known pair of independent fee paragraphs. If this
        // template changes, leave all the platform text in its original order.
        const span = get('h3 span', content);
        if (span) {
          if (!span.switchMethod) {
            const [usdt, br, ...refund] = span.childNodes;
            if (
              br?.nodeName === 'BR' ? (/^u\s*付.*手续费/i.test(usdt.data) ? /^支付宝退款/.test(refund[0]?.data) : false) : false
            ) {
              const other = el('details', 'xj-other');
              content.append(other);
              span.switchMethod = (isAli, isCoin) => {
                other.open = false;
                other.hidden = !isAli ? !isCoin : false;
                span.replaceChildren(usdt, br, ...refund);
                if (!other.hidden) {
                  br.remove();
                  other.replaceChildren(tx('summary', '其他付款方式说明'), ...(isAli ? [usdt] : refund));
                }
              };
            }
          }
          span.switchMethod?.(ali, chain);
        }
        const guide = group(
          'xj-payment',
          tx('strong', method),
          tx('b', ali ? '核对收银台金额与有效期' : chain ? '请核对转账网络和到账金额' : '请核对付款方式和金额'),
          tx(
            'p',
            chain ? '网络选错可能无法找回。请留意提币费，地址过期后请勿转账。' : '已扣款请勿重复下单，可在「订单查询」核对状态。',
          ),
        );
        if (ali) addClass(guide, 'xj-ali');
        if (chain) addClass(guide, 'k-alert');
        guide.firstChild.prepend(icon(chain ? 'coin' : 'wallet'));
        if (span?.switchMethod) {
          const title = ali ? '退款手续费' : '手续费说明';
          const heading = get('.k-heading', content);
          if (heading) heading.lastChild.data = title;
          else
            for (const [i, term] of all('h3', content).entries()) {
              attr(term, 'role', 'presentation');
              panel(term, i ? 'verify' : 'order', i ? '联系方式与交付' : title).append(term);
            }
        }
        get('.xj-payment', content)?.remove();
        content.prepend(guide);
        region(content, '支付说明');
      };
      watch(doc.body, () => {
        const n = get('.tokyo-order-confirm-modal:not(.xj-review):has(.tokyo-order-confirm-check input)');
        if (!n || label('h3', n) !== '下单前确认') return;
        const content = get('.tokyo-order-confirm-content', n);
        if (!content) return;
        const sku = activeVariant();
        const quantity = get('.qty-group input', form)?.value;
        const sum = price(textOf(current));
        const recap = group(
          'xj-recap',
          brand(p.i),
          tx('b', p.title),
          tx('strong', sum ? cny(sum) : ''),
          tx('small', str(sku ? label('.tokyo-sku-name', sku) : '数量', ' × ', quantity || 1)),
          tx('small', method),
        );
        if (tip.style.color) recap.append(tx('em', tip.textContent));
        const body = detail ? get('.xj-d', detail) : null;
        if (body) {
          const tabs = all('[role=tab]', body);
          // Reuse the live, trusted product chapters. The underlying platform
          // dialog stays mounted, including its checkbox and scroll position.
          const readChapter = (i, entry) => {
            const position = content.scrollTop;
            const point = el('span');
            body.before(point);
            const d = modal('verify', '商品说明', body);
            nameFor(d, '商品说明');
            d.firstChild.textContent = '返回确认';
            tabs[i].click();
            const more = get('details', body);
            if (!i) if (more) more.open = true;
            const target = all('p', body).find((n) =>
              (i ? /我们处理的情况/ : /怎么选渠道|充值前账号检查/).test(n.textContent) ? n.offsetWidth : false,
            );
            target?.scrollIntoView({ block: 'start' });
            on(d, 'close', () => {
              point.replaceWith(body);
              content.scrollTop = position;
              focusAt(entry);
            });
          };
          // Preserve terms verbatim and keep links beside the applicable clause.
          for (const p of all('p', content))
            for (const t of [...p.childNodes]) {
              const m = t.data?.match(/怎么选渠道|我们处理的情况|9 条账号条件/);
              if (!m) continue;
              const i = m[0] === '我们处理的情况' ? 2 : 0;
              if (!tabs[i]) continue;
              const part = t.splitText(m.index);
              part.splitText(m[0].length);
              const b = button(m[0], () => readChapter(i, b), 'xj-inline');
              part.replaceWith(b);
            }
        }
        addClass(n, 'xj-review');
        attr(n, 'role', 'dialog');
        nameFor(n, '下单前确认');
        sections(content, recap);
        region(content, '购买条款');
        if (doc.hasFocus()) focusAt(content);
      });
      on(doc, 'keydown', (e) => {
        const d = e.target.closest('.xj-review,.order-payment-notice__dialog');
        if (!d) return;
        if (e.key === 'Escape') get('.tokyo-order-confirm-cancel', d)?.click();
        if (e.key !== 'Tab') return;
        const stops = all('button:enabled,input,summary,a[href],[tabindex="0"]', d).filter((n) => n.offsetWidth);
        if (e.shiftKey) stops.reverse();
        if (stops.at(-1) === e.target) {
          e.preventDefault();
          stops[0].focus();
        }
      });
      const payments = () => {
        for (const a of all('a.pay', form)) {
          a.tabIndex = 0;
          attr(a, 'role', 'button');
        }
        for (const i of all('.pay img:not([alt])', form)) i.alt = '';
      };
      payments();
      watch(pay || form, payments, { subtree: true, childList: true });
      return;
    }

    // A category change in the isolated list must create a single top-level
    // entry. WebKit discards child-only history as the previous frame exits.
    if (host) {
      const push = history.pushState.bind(history);
      history.pushState = (state, title, url) => {
        if (state !== null || !sale.test(url)) return push(state, title, url);
        history.replaceState(state, title, url);
        window.parent.history.pushState({ xj: url }, title, url);
      };
    }
    const [list, tree, head, search, goSearch] = controls;
    const panel = get('.tokyo-catalog-panel', main);
    nameFor(search, '搜索订阅');
    search.placeholder = '搜索订阅';
    search.before(icon('search'));
    const heading = el('h1'),
      count = el('span', 'xj-count');
    attr(count, 'role', 'status');
    const subbar = group(
      'xj-subbar',
      group('xj-heading', heading, count),
      el('p', 'xj-subnote', '点「省 ¥」查看参考价、汇率日期和差额'),
    );
    get('.tokyo-catalog-body', panel).before(subbar);

    const bar = group('xj-filters');
    const empty = group('xj-empty', tx('b', '没有符合条件的订阅'), tx('p', '换个关键词，或切换其他品牌看看。'));
    const filters = ['全部', '账号充值', '成品账号'].map((name, k) => button(name, () => setKind(k)));
    bar.append(...filters);
    head.prepend(bar);
    panel.append(empty);
    empty.hidden = true;
    main.append(rail);

    const more = group('xj-faq');
    for (const [q, ans] of [
      ['账号充值和成品账号怎么选？', '用原账号选「账号充值」，先核对账号条件。需要独立新账号选「成品账号」。'],
      ['下单后怎么核对交付？', '打开订单详情，对照订阅页核对账号、套餐与有效期。'],
      ['遇到问题怎么联系售后？', '点「问题反馈」整理说明，附订单号和打码截图发给店铺客服。'],
    ]) {
      const d = el('details');
      d.append(tx('summary', q), tx('p', ans));
      more.append(d);
    }
    panel.append(more);

    const preview = (p) => {
      if (/5x\s*\/\s*20x/i.test(p.name)) return '5× / 20× 多规格可选，按规格核对库存';
      if (p.kind === 2) return '交付独立账号，与原账号分开使用';
      if (p.band) return '官方直充至自有账号，下单前核对适用条件';
      return p.term ? '直充至自有账号，下单前请先核对账号要求' : '下单前请核对套餐规格与适用条件';
    };
    const model = new WeakMap();
    let kind = 0;

    let frame;
    const positionTabs = () => {
      for (const track of [tree, bar]) {
        const activeTab = get('[aria-pressed=true]', track);
        for (const b of all('button[aria-pressed]', track)) b.tabIndex = !activeTab || b === activeTab ? 0 : -1;
        const dir = slideBar(track, activeTab);
        if (dir) list.style.setProperty('--from', dir > 0 ? '10px' : '-10px');
      }
    };
    const step = (track, direction) => {
      const tabs = all('button[aria-pressed]', track)
        .filter((b) => b.offsetWidth)
        .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      const index = tabs.indexOf(get('[aria-pressed=true]', track));
      if (index >= 0) tabs[index - -direction]?.click();
    };
    for (const track of [tree, bar]) {
      attr(track, 'role', 'toolbar');
      nameFor(track, track === tree ? '订阅品牌' : '交付方式');
      observeSize(track, positionTabs);
      swipe(track, (dir) => step(track, dir));
      on(track, 'keydown', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        step(track, e.key === 'ArrowRight' ? 1 : -1);
        requestAnimationFrame(() => focusAt(get('[aria-pressed=true]', track)));
      });
    }
    const gptName = /^(?:chat)?gpt(?:$|[（( ])/i;
    const categories = () => {
      let name = '订阅选购';
      for (const node of all('.tokyo-category-node', tree)) {
        const b = get('.tokyo-category-link', node);
        if (!b) continue;
        const raw = label('.tokyo-category-name', b);
        const id = [/^(今日推荐|推荐商品|精选)$/, gptName, /^claude$/i, /^(?:谷歌|gemini)$/i].findIndex((r) => r.test(raw));
        node.hidden = !(id >= 0);
        if (node.hidden) continue;
        const current = b.classList.contains('is-active');
        attr(b, 'aria-pressed', current);
        const text = id ? names[id - 1] : '精选订阅';
        if (current) name = text;
        if (!get('.xj-cat', b)) {
          node.style.order = id || 4;
          if (id === 1) addClass(b, 'xj-default');
          const c = el('span', 'xj-cat', id ? text : '精选');
          if (!id) addClass(c, 'xj-pick');
          c.prepend(id ? brand(id - 1) : icon('grid'));
          b.append(c);
        }
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(positionTabs);
      heading.textContent = name;
      if (!panel.hidden) describe(0, name);
    };

    const seen = new Map();
    let root = here();
    const remember = () => {
      seen.set(root, {
        nodes: [...list.children],
        kind,
        current: get('.tokyo-category-link.is-active', tree)?.dataset.id,
      });
    };
    const recall = (targetPath) => {
      const snap = seen.get(targetPath);
      if (targetPath === root || !snap) return;
      root = targetPath;
      for (const b of all('.tokyo-category-link', tree)) toggleClass(b, 'is-active', b.dataset.id === snap.current);
      list.replaceChildren(...snap.nodes);
      setKind(snap.kind);
    };

    const update = () => {
      categories();
      let total = 0;
      const rows = all('tr.tokyo-commodity-row', list);
      for (const row of rows) {
        let p = model.get(row);
        if (!p) {
          p = info(label('.tokyo-commodity-name', row), label('.tokyo-commodity-tags', row));
          const anchor = get('.tokyo-commodity-anchor', row);
          if (!p || !anchor) {
            row.hidden = true;
            continue;
          }
          const tab = el('span', 'xj-tab');
          const tag = el('span', 'xj-plan', names[p.i]);
          if (p.tier) {
            row.dataset.band = p.band || p.tier;
            tag.append(tx('b', p.tier));
          }
          row.dataset.kind = p.kind;
          const flow = el('span', 'xj-type', joinedLabel(p.type, p.term));
          tab.append(brand(p.i), group('', tag, flow));
          const raw = get('.tokyo-commodity-name', anchor);
          anchor.title = p.name;
          if (p.kind) raw.after(el('span', 'xj-plain', preview(p)));
          anchor.prepend(tab);
          addClass(row, tones[p.i], 'xj-row');
          const buy = get('.tokyo-commodity-action-link', row);
          if (buy) buy.append(icon('right'));
          if (/5x\s*\/|不同规格|多规格/i.test(p.name)) addClass(row, 'xj-options');
          model.set(row, p);
        }
        compare(p, get('.tokyo-commodity-price-main', row), get('.tokyo-commodity-price', row));
        row.hidden = !!kind ? kind !== p.kind : false;
        if (!row.hidden) total -= -1;
      }
      count.textContent = rows.length ? [total, '款'].join(' ') : '';
      empty.hidden = !!total || !rows.length;
    };
    const setKind = (k) => {
      kind = k;
      filters.forEach((b, j) => attr(b, 'aria-pressed', j === k));
      update();
    };
    setKind(0);
    watch(list, () => {
      root = here();
      update();
      if (host) window.parent.document.title = doc.title;
    });
    watch(tree, categories);
    const reset = () => setKind(0);
    on(goSearch, 'click', reset);
    on(search, 'keydown', (e) => {
      if (e.key === 'Enter') reset();
    });

    on(window, 'popstate', () => {
      if (sale.test(here())) recall(here());
    });
    on(
      tree,
      'click',
      (e) => {
        if (!e.target.closest('.tokyo-category-link')) return;
        remember();
        reset();
        window.scrollTo(0, 0);
      },
      true,
    );
    let first = path === '/'
      ? !search.value
        ? ![...new URLSearchParams(location.search).keys()].some((k) => /^(?:q|cat|search|keyword|category)$/i.test(k))
        : false
      : false;
    // The current Tokyo controller reads this server-provided page setting
    // on startup. Use native category data and keep explicit URLs intact.
    if (first) {
      const page = get('.tokyo-page[data-default-category="0"]');
      try {
        const entry = JSON.parse(label('#tokyo-catalog-start')).find((x) => gptName.test(x.name));
        if (page ? /^\d{1,12}$/.test(entry?.id) : false) page.dataset.defaultCategory = entry.id;
      } catch {
        /* Older themes use the category-button fallback below. */
      }
    }
    const stopDefault = () => {
      first = false;
    };
    const chooseFirst = () => {
      if (!first || !get('.tokyo-commodity-row', list)) return;
      const current = get('.tokyo-category-link.is-active', tree);
      const gpt = get('.xj-default', tree);
      if (!gpt || !current) return;
      first = false;
      if (current === gpt || !get('.xj-pick', current)) return;
      gpt.click();
    };
    on(search, 'input', stopDefault);
    on(window, 'popstate', stopDefault);
    for (const n of [bar, tree, list, goSearch]) on(n, 'click', stopDefault);
    for (const n of [tree, list]) watch(n, chooseFirst);
    ready(() => setTimeout(chooseFirst, 0));
  }

  if (doc.readyState === 'loading' ? !get('main,footer') : false)
    doc.addEventListener('DOMContentLoaded', render, { once: true });
  else render();
}
