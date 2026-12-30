/** Panel bo'limlari (admin/ustoz) — tepada tugma qatori chiqmasin uchun
 *  ular profil/menyu oynasiga chiqariladi. Panellar shu yerga ro'yxatni e'lon qiladi,
 *  foydalanuvchi oynadan tanlaydi. */

export type PanelSection = { id: string; label: string; icon: string };

let items: PanelSection[] = [];
let handler: ((id: string) => void) | null = null;
let sig = '';
const subs = new Set<() => void>();

const emit = () => subs.forEach((f) => f());

export const panelSections = {
  publish(next: PanelSection[], onPick: (id: string) => void) {
    handler = onPick;
    const nextSig = next.map((s) => s.id + s.label).join('|');
    if (nextSig !== sig) {
      sig = nextSig;
      items = next;
      emit();
    }
  },
  list: () => items,
  pick(id: string) { handler?.(id); },
  subscribe(f: () => void) {
    subs.add(f);
    return () => { subs.delete(f); };
  },
  reset() {
    items = [];
    handler = null;
    if (sig !== '') { sig = ''; emit(); }
  },
};
