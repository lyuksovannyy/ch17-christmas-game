import type { Color, Role } from 'chessops/types';
import { GLYPH } from '../scene/coords';
import { h, modal } from './dom';

export function pickPromotion(color: Color, roles: Role[]): Promise<Role | undefined> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: Role | undefined) => {
      if (done) return;
      done = true;
      close();
      resolve(r);
    };
    const close = modal(
      h('div', {}, h('h2', {}, 'Promote to'), h('div', { class: 'promo' }, ...roles.map((r) => h('button', { class: 'ghost', title: r, onclick: () => finish(r) }, GLYPH[color][r])))),
      { dismissable: true, onClose: () => finish(undefined) },
    );
  });
}
