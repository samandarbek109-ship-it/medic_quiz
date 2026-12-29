// Telegram WebApp SDK wrapper
declare global { interface Window { Telegram?: any } }
export interface TgUser { id:number; first_name:string; last_name?:string; username?:string; photo_url?:string; language_code?:string }

export function getWebApp(){ return window.Telegram?.WebApp }
/** Telegram `themeParams` → CSS o'zgaruvchilari (light/dark to'liq qo'llab-quvvatlanadi) */
export function applyTelegramTheme(){
  const wa = getWebApp();
  const tp = wa?.themeParams ?? {};
  const root = document.documentElement;
  const map: Record<string,string> = {
    '--tg-bg': 'bg_color',
    '--tg-sec': 'secondary_bg_color',
    '--tg-text': 'text_color',
    '--tg-hint': 'hint_color',
    '--tg-link': 'link_color',
    '--tg-btn': 'button_color',
    '--tg-btn-text': 'button_text_color',
    '--tg-header': 'header_bg_color',
    '--tg-accent': 'accent_text_color',
  };
  Object.entries(map).forEach(([css, key]) => {
    const v = (tp as any)[key];
    if (v) root.style.setProperty(css, v);
  });
  // separator / section ranglari
  if ((tp as any).section_separator_color) root.style.setProperty('--tg-line', (tp as any).section_separator_color);
  else if ((tp as any).secondary_bg_color) {
    root.style.setProperty('--tg-line', (wa?.colorScheme === 'dark' ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.09)'));
  }
  // sxema: Telegram bergisi ustuvor, bo'lmasa tizim
  const scheme = wa?.colorScheme || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.dataset.scheme = scheme === 'dark' ? 'dark' : 'light';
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
  Object.entries(legacy).forEach(([dst, src]) => {
    const v = getComputedStyle(root).getPropertyValue(src).trim();
    if (v) root.style.setProperty(dst, v);
  });
  try {
    wa?.setHeaderColor?.((tp as any).header_bg_color ?? (wa?.colorScheme === 'dark' ? '#17212b' : '#ffffff'));
    wa?.setBackgroundColor?.((tp as any).bg_color ?? (wa?.colorScheme === 'dark' ? '#17212b' : '#ffffff'));
    (wa as any)?.setBottomBarColor?.((tp as any).secondary_bg_color ?? '#efeff4');
  } catch {}
}

let themeBound = false;
export function initTelegram(){
  const wa = getWebApp();
  if (!wa) return null;
  try {
    wa.ready(); wa.expand();
    (wa as any).disableVerticalSwipes?.();   // chat ichida scroll "sakramasin"
    applyTelegramTheme();
    if (!themeBound) {
      wa.onEvent?.('themeChanged', applyTelegramTheme);
      themeBound = true;
    }
  } catch {}
  return wa;
}
export function isInTelegram(){ return !!getWebApp()?.initData }
export function getTgUser(): TgUser | null { return getWebApp()?.initDataUnsafe?.user ?? null }
export function getInitData(): string { return getWebApp()?.initData ?? '' }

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
