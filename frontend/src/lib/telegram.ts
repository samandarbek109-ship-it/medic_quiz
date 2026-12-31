// Telegram WebApp SDK wrapper
import { applyLook } from './look';
declare global { interface Window { Telegram?: any } }
export interface TgUser { id:number; first_name:string; last_name?:string; username?:string; photo_url?:string; language_code?:string }

export function getWebApp(){ return window.Telegram?.WebApp }
/** «Aura» dizayn tizimi: Telegram themeParams o'rniga o'z palitramiz (light/dark) */
const AURA = {
  dark: {
    '--tg-bg': '#080d17',
    '--tg-sec': '#111a29',
    '--tg-surface': 'rgba(255,255,255,.06)',
    '--tg-surface-2': 'rgba(255,255,255,.1)',
    '--tg-text': '#edf2fb',
    '--tg-hint': '#9caac0',
    '--tg-line': 'rgba(255,255,255,.08)',
    '--tg-link': '#7ea2ff',
    '--tg-btn': '#3d6ff5',
    '--tg-btn-text': '#ffffff',
    '--tg-header': '#080d17',
    '--tg-accent': '#7ea2ff',
    '--tg-chat': '#0c1421',
    '--tg-bubble-in': '#16202f',
    '--tg-bubble-out': '#1c2f52',
    '--tg-ok': '#24c58b',
    '--tg-warn': '#f4a13a',
    '--tg-bad': '#f45c9c',
  },
  light: {
    '--tg-bg': '#e9edf7',
    '--tg-sec': '#ffffff',
    '--tg-surface': '#f3f6fc',
    '--tg-surface-2': '#e8eefa',
    '--tg-text': '#0d1728',
    '--tg-hint': '#5a6b88',
    '--tg-line': 'rgba(15,32,66,.09)',
    '--tg-link': '#3d6ff5',
    '--tg-btn': '#3d6ff5',
    '--tg-btn-text': '#ffffff',
    '--tg-header': '#e9edf7',
    '--tg-accent': '#3d6ff5',
    '--tg-chat': '#dfe5f3',
    '--tg-bubble-in': '#ffffff',
    '--tg-bubble-out': '#e2ebff',
    '--tg-ok': '#12a06b',
    '--tg-warn': '#c9821f',
    '--tg-bad': '#e0447f',
  },
} as const;

export function applyTelegramTheme(){
  /* foydalanuvchi tanlagan uslub ustun — Telegram mavzusi uni bosib ketmaydi */
  try {
    const saved = localStorage.getItem('mq_look_v2');
    if (saved) { applyLook(); return; }
  } catch { /* jim */ }
  const wa = getWebApp();
  const root = document.documentElement;
  const scheme = (wa?.colorScheme || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark' ? 'dark' : 'light';
  root.dataset.scheme = scheme;
  const pal = AURA[scheme];
  Object.entries(pal).forEach(([k, v]) => root.style.setProperty(k, v));
  // eski nomlar (boshqa joylarda ishlatilgan bo'lsa)
  const legacy: Record<string,string> = {
    '--tg-theme-bg-color': '--tg-bg',
    '--tg-theme-secondary-bg-color': '--tg-sec',
    '--tg-theme-text-color': '--tg-text',
    '--tg-theme-hint-color': '--tg-hint',
    '--tg-theme-link-color': '--tg-link',
    '--tg-theme-button-color': '--tg-btn',
    '--tg-theme-button-text-color': '--tg-btn-text',
  };
  Object.entries(legacy).forEach(([dst, src]) => root.style.setProperty(dst, pal[src as keyof typeof pal]));
  try {
    wa?.setHeaderColor?.(scheme === 'dark' ? '#080d17' : '#e9edf7');
    wa?.setBackgroundColor?.(scheme === 'dark' ? '#080d17' : '#e9edf7');
    (wa as any)?.setBottomBarColor?.(scheme === 'dark' ? '#111a29' : '#ffffff');
  } catch {}
}

let themeBound = false;
/** xavfsiz hudud (fullscreen'da notch / pastki chiziq) — CSS o'zgaruvchilari */
export function applySafeArea(){
  const wa: any = getWebApp();
  if (!wa) return;
  try {
    const top = Number(wa.contentSafeAreaInset?.top ?? 0) + Number(wa.safeAreaInset?.top ?? 0);
    const bottom = Number(wa.contentSafeAreaInset?.bottom ?? 0) + Number(wa.safeAreaInset?.bottom ?? 0);
    const root = document.documentElement;
    root.style.setProperty('--tg-safe-top', `${top}px`);
    root.style.setProperty('--tg-safe-bottom', `${bottom}px`);
    root.style.setProperty('--tg-fs', wa.isFullscreen ? '1' : '0');
  } catch {}
}

export function initTelegram(){
  const wa: any = getWebApp();
  if (!wa) return null;
  try {
    wa.ready(); wa.expand();
    wa.disableVerticalSwipes?.();   // scroll paytida oyna yopilib ketmasin
    /* to'liq ekran (Bot API 8+): baland ekran, notch hisobga olinadi */
    if (typeof wa.requestFullscreen === 'function' && wa.isFullscreen === false) {
      const p = wa.requestFullscreen();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
    applySafeArea();
    applyTelegramTheme();
    if (!themeBound) {
      wa.onEvent?.('themeChanged', applyTelegramTheme);
      wa.onEvent?.('fullscreenChanged', applySafeArea);
      wa.onEvent?.('safeAreaChanged', applySafeArea);
      wa.onEvent?.('viewportChanged', applySafeArea);
      themeBound = true;
    }
  } catch {}
  return wa;
}
export function isInTelegram(){ return !!getWebApp()?.initData }
export function getTgUser(): TgUser | null { return getWebApp()?.initDataUnsafe?.user ?? null }
export function getInitData(): string { return getWebApp()?.initData ?? '' }

/** Mini App «direct link» parametri: t.me/<bot>?startapp=lesson_<id> → «lesson_<id>».
    Telegram uni initData ichida (start_param) va URL'da (tgWebAppStartParam) beradi. */
export function getStartParam(): string {
  try {
    const wa = getWebApp();
    const fromTg = String(wa?.initDataUnsafe?.start_param ?? wa?.initDataUnsafe?.startapp ?? '').trim();
    if (fromTg) return fromTg;
    const q = new URLSearchParams(window.location.search);
    return String(q.get('tgWebAppStartParam') ?? q.get('startapp') ?? '').trim();
  } catch { return ''; }
}

export function haptic(type: 'light'|'medium'|'heavy'|'success'|'error'|'warning' = 'light'){
  try{ getWebApp()?.HapticFeedback?.impactOccurred?.(type); }catch{}
}
export function notifyHaptic(kind: 'success'|'error'|'warning'){ try{ getWebApp()?.HapticFeedback?.notificationOccurred?.(kind); }catch{} }
export function showBackButton(show:boolean, onClick?:()=>void){
  const wa=getWebApp(); if(!wa) return;
  try{ if(show){ wa.BackButton.show(); if(onClick) wa.BackButton.onClick(onClick); } else wa.BackButton.hide(); }catch{}
}
export function showMainButton(text:string, onClick:()=>void, opts?:{color?:string; disabled?:boolean}){
  const wa=getWebApp(); if(!wa) return;
  try{
    wa.MainButton.setText(text);
    if(opts?.color) wa.MainButton.setParams({color:opts.color});
    opts?.disabled ? wa.MainButton.disable() : wa.MainButton.enable();
    wa.MainButton.show(); wa.MainButton.onClick(onClick);
  }catch{}
}
export function hideMainButton(){ try{ getWebApp()?.MainButton?.hide(); }catch{} }
export function popup(msg:string){ try{ getWebApp()?.showPopup?.({message:msg, buttons:[{type:'ok'}]}); }catch{ alert(msg); } }
export function confirmPopup(msg:string, onOk:()=>void){
  try{ const wa=getWebApp(); if(wa?.showConfirm) wa.showConfirm(msg, onOk); else if(window.confirm(msg)) onOk(); }
  catch{ if(window.confirm(msg)) onOk(); }
}
export function shareLink(url:string, text?:string){
  try{ getWebApp()?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text??'')}`); }
  catch{ navigator.clipboard?.writeText(url); }
}
