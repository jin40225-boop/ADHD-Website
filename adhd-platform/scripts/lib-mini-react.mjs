/**
 * 給 check-mail-recipients.mjs 用的極小 React：真的跑元件與 effect、真的按按鈕，
 * 不需要 DOM，也不必為了測試多裝套件。只做後台頁面用得到的 hooks。
 */
export const Fragment = 'fragment';
export const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
export const jsxs = jsx;
export const createElement = (type, props, ...children) => ({ type, props: { ...(props ?? {}), children }, key: props?.key });

let current; let cursor = 0; let dirty = false; let instances = new Map(); let effects = []; let rootElement; let tree;
const same = (a, b) => a && b && a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
function slot(init) {
  const instance = current; const i = cursor++;
  if (i >= instance.hooks.length) instance.hooks.push(init());
  return instance.hooks[i];
}
export function useState(initial) {
  const hook = slot(() => ({ value: typeof initial === 'function' ? initial() : initial }));
  hook.set ??= (next) => {
    const value = typeof next === 'function' ? next(hook.value) : next;
    if (!Object.is(value, hook.value)) { hook.value = value; dirty = true; }
  };
  return [hook.value, hook.set];
}
export const useRef = (initial) => slot(() => ({ current: initial }));
export function useMemo(make, deps) {
  const hook = slot(() => ({}));
  if (!same(hook.deps, deps)) { hook.value = make(); hook.deps = deps; }
  return hook.value;
}
export const useCallback = (fn, deps) => useMemo(() => fn, deps);
export function useEffect(run, deps) {
  const hook = slot(() => ({ effect: true }));
  if (!deps || !same(hook.deps, deps)) { hook.deps = deps; effects.push({ hook, run }); }
}

function expand(node, path, seen) {
  if (node === null || node === undefined || typeof node === 'boolean') return [];
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return node.flatMap((child, i) => expand(child, `${path}.${child?.key ?? i}`, seen));
  if (typeof node.type === 'function') {
    const id = `${path}<${node.type.name}:${node.key ?? ''}>`;
    let instance = instances.get(id);
    if (!instance) { instance = { hooks: [] }; instances.set(id, instance); }
    seen.add(id); current = instance; cursor = 0;
    return expand(node.type(node.props), id, seen);
  }
  const children = expand(node.props.children, `${path}/${node.type}`, seen);
  return node.type === Fragment ? children : [{ type: node.type, props: node.props, children }];
}
function pass() {
  dirty = false; effects = [];
  const seen = new Set();
  tree = expand(rootElement, 'root', seen);
  for (const [id, instance] of instances) {
    if (seen.has(id)) continue;
    for (const hook of instance.hooks) if (hook?.effect) hook.cleanup?.();
    instances.delete(id);
  }
  for (const { hook, run } of effects) { hook.cleanup?.(); const cleanup = run(); hook.cleanup = typeof cleanup === 'function' ? cleanup : undefined; }
}
export async function settle() {
  for (let i = 0; i < 30; i += 1) { await new Promise((done) => setImmediate(done)); if (dirty) pass(); }
}
export async function mount(component) {
  for (const instance of instances.values()) for (const hook of instance.hooks) if (hook?.effect) hook.cleanup?.();
  instances = new Map(); rootElement = jsx(component, {}); pass(); await settle();
}
/** 網址換了但元件不重掛（同一頁內點連結）。 */
export async function refresh() { dirty = true; await settle(); }
export function findAll(predicate, nodes = tree) {
  return nodes.flatMap((node) => typeof node === 'string' ? [] : [...(predicate(node) ? [node] : []), ...findAll(predicate, node.children)]);
}
export const text = (node = tree) => Array.isArray(node) ? node.map((item) => text(item)).join('') : typeof node === 'string' ? node : text(node.children);
