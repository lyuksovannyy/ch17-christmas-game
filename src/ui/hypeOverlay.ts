import type { HypeEvent } from '../fx/hype';
import { h, uiRoot } from './dom';

export interface HypeParts {
  popups: boolean;
  combo: boolean;
  glow: boolean;
}

/** DOM side of ADHD mode: big popups and a combo counter. */
export class HypeOverlay {
  private layer = h('div', { class: 'hype-layer' });
  private combo = h('div', { class: 'combo' });
  private comboCount = 0;
  private parts: HypeParts = { popups: false, combo: false, glow: false };

  constructor() {
    this.layer.append(this.combo);
    uiRoot().append(this.layer);
  }

  show(events: HypeEvent[]): void {
    if (!this.parts.popups) return;
    events.forEach((e, i) => {
      window.setTimeout(() => {
        const el = h('div', { class: `hype l${e.level}`, style: `top:${34 + i * 9}%` }, e.text);
        this.layer.append(el);
        window.setTimeout(() => el.remove(), 1400);
      }, i * 260);
    });
  }

  /** Every move feeds the combo; quiet moves decay it. */
  tick(hot: boolean): void {
    if (!this.parts.combo) return;
    this.comboCount = hot ? this.comboCount + 1 : Math.max(0, this.comboCount - 1);
    this.combo.textContent = this.comboCount > 1 ? `🔥 COMBO ×${this.comboCount}` : '';
    this.combo.classList.add('bump');
    window.setTimeout(() => this.combo.classList.remove('bump'), 150);
  }

  reset(): void {
    this.comboCount = 0;
    this.combo.textContent = '';
    this.layer.querySelectorAll('.hype').forEach((e) => e.remove());
  }

  /** Enable each ADHD overlay part independently. */
  configure(parts: HypeParts): void {
    this.parts = parts;
    this.layer.style.display = parts.popups || parts.combo ? '' : 'none';
    this.combo.style.display = parts.combo ? '' : 'none';
    if (!parts.combo) this.comboCount = 0;
    document.body.classList.toggle('adhd-glow', parts.glow);
  }
}
