type Props = Record<string, unknown> & { class?: string; style?: string };
type Child = Node | string | number | false | null | undefined;

/** Tiny hyperscript helper. `on*` props become listeners. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'style') el.setAttribute('style', String(v));
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== false && c !== null && c !== undefined) el.append(c instanceof Node ? c : String(c));
  return el;
}

export const uiRoot = (): HTMLElement => document.getElementById('ui')!;

/** Modal dialog. Returns a close function. */
export function modal(content: HTMLElement, opts: { dismissable?: boolean; onClose?: () => void; cls?: string } = {}): () => void {
  const back = h('div', { class: `modal-back ${opts.cls ?? ''}` }, h('div', { class: 'modal' }, content));
  const close = () => {
    back.remove();
    opts.onClose?.();
  };
  if (opts.dismissable) {
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) close();
    });
  }
  uiRoot().append(back);
  return close;
}

export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('small', {}, hint) : null);
}

export function select<T extends string>(options: readonly { value: T; label: string }[], value: T, onChange: (v: T) => void): HTMLSelectElement {
  const s = h('select', { onchange: () => onChange(s.value as T) }, ...options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
  return s;
}

export function toggle(checked: boolean, onChange: (v: boolean) => void, disabled = false): HTMLInputElement {
  const i = h('input', { type: 'checkbox', checked, disabled, onchange: () => onChange(i.checked) });
  return i;
}
