// A minimal DOM for adapter tests: parses well-formed synthetic HTML into elements that expose
// the plain properties the adapter reads (children, id, tagName, textContent, getAttribute,
// nextElementSibling, selectedOptions). It is not a general HTML parser.
const VOID = new Set(['area','base','br','col','embed','hr','img','input','link','meta','source','track','wbr']);
const RAW = new Set(['script','style']);
const decode = s => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",nbsp:' '})[e]);

class Text { constructor(value) { this.nodeType = 3; this.data = value; } get textContent() { return this.data; } }

class Element {
  constructor(name, attributes) {
    this.nodeType = 1; this.tagName = name.toUpperCase(); this.attrs = attributes;
    this.childNodes = []; this.parentElement = null;
  }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get id() { return this.attrs.id ?? ''; }
  get type() { return this.attrs.type ?? ''; }
  get src() { return this.attrs.src ?? ''; }
  get name() { return this.attrs.name ?? ''; }
  getAttribute(name) { return Object.hasOwn(this.attrs, name) ? this.attrs[name] : null; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  get nextElementSibling() {
    const siblings = this.parentElement?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  get descendants() { return this.children.flatMap(c => [c, ...c.descendants]); }
  // <option>
  get text() { return this.textContent; }
  get value() { return this.attrs.value ?? this.textContent; }
  // <select>
  get options() { return this.descendants.filter(x => x.tagName === 'OPTION'); }
  get selectedOptions() {
    const chosen = this.options.filter(o => Object.hasOwn(o.attrs, 'selected'));
    return chosen.length ? chosen.slice(0, 1) : this.options.slice(0, 1);
  }
}

export function parseHTML(html) {
  const root = new Element('#document', {});
  const stack = [root];
  const top = () => stack.at(-1);
  const append = node => { if (node.nodeType === 1) node.parentElement = top() === root ? null : top(); top().childNodes.push(node); };
  let i = 0;
  while (i < html.length) {
    if (html.startsWith('<!--', i)) { i = html.indexOf('-->', i) + 3; continue; }
    if (html.startsWith('<!', i)) { i = html.indexOf('>', i) + 1; continue; }
    if (html.startsWith('</', i)) {
      const end = html.indexOf('>', i);
      const name = html.slice(i + 2, end).trim().toUpperCase();
      const at = stack.map(e => e.tagName).lastIndexOf(name);
      if (at > 0) stack.length = at;
      i = end + 1; continue;
    }
    if (html[i] === '<' && /[a-zA-Z]/.test(html[i + 1] ?? '')) {
      const end = html.indexOf('>', i);
      const source = html.slice(i + 1, end).replace(/\/$/, '');
      const name = source.match(/^[a-zA-Z0-9-]+/)[0].toLowerCase();
      const attributes = {};
      for (const m of source.slice(name.length).matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g)) {
        attributes[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
      }
      const element = new Element(name, attributes);
      append(element);
      i = end + 1;
      if (RAW.has(name)) {
        const close = html.toLowerCase().indexOf(`</${name}`, i);
        element.childNodes.push(new Text(html.slice(i, close)));
        i = html.indexOf('>', close) + 1;
      } else if (!VOID.has(name)) stack.push(element);
      continue;
    }
    const next = html.indexOf('<', i + 1);
    const end = next === -1 ? html.length : next;
    append(new Text(decode(html.slice(i, end))));
    i = end;
  }
  const all = root.descendants;
  const documentElement = root.children.find(x => x.tagName === 'HTML') ?? root;
  return {
    readyState: 'complete',
    documentElement,
    body: all.find(x => x.tagName === 'BODY') ?? documentElement,
    scripts: all.filter(x => x.tagName === 'SCRIPT'),
    getElementById: id => all.find(x => x.id === id) ?? null,
  };
}
