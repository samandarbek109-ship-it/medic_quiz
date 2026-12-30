/** Ustoz obunasi tariflari (narx va imkoniyatlar) — bir joyda */
export type PlanKey = 'free' | 'start' | 'pro' | 'business';

export type Plan = {
  key: PlanKey;
  name: string;
  price: number;      // so'm / oy
  days: number;       // necha kunlik obuna
  grad: string;
  note: string;
  features: string[];
};

export const PLANS: Plan[] = [
  {
    key: 'start', name: 'START', price: 49_000, days: 30,
    grad: 'linear-gradient(135deg,#0ea5e9,#2563eb)',
    note: 'Yangi boshlovchi ustoz uchun',
    features: ['1 guruh · 30 o‘quvchi', '109 dars + kitob qoidalari', 'Testlar va reyting', 'Bot va mini-ilova'],
  },
  {
    key: 'pro', name: 'PRO', price: 99_000, days: 30,
    grad: 'linear-gradient(135deg,#8b5cf6,#6d28d9)',
    note: 'Eng ko‘p tanlanadigan tarif',
    features: ['5 guruh · 150 o‘quvchi', 'Jonli dars (Meet / Jitsi)', 'AI ustoz + ovozli javob', 'Reklama va e’lonlar', 'To‘liq statistika'],
  },
  {
    key: 'business', name: 'BUSINESS', price: 199_000, days: 30,
    grad: 'linear-gradient(135deg,#f59e0b,#b45309)',
    note: 'Ustozlar jamoasi uchun',
    features: ['Cheksiz guruh va o‘quvchi', 'Bir nechta ustoz (jamoa)', 'Barcha PRO imkoniyatlari', 'Shaxsiy brending va e’lonlar', 'Ustuvor qo‘llab-quvvatlash'],
  },
];

export const PLAN_BY_KEY: Record<string, Plan> = PLANS.reduce((m, p) => ({ ...m, [p.key]: p }), {} as any);
