// Telegram WebApp SDK wrapper
declare global { interface Window { Telegram?: any } }
export interface TgUser { id:number; first_name:string; last_name?:string; username?:string; photo_url?:string; language_code?:string }

export function getWebApp(){ return window.Telegram?.WebApp }
export function initTelegram(){
  const wa = getWebApp(); if(!wa) return null;
  try{
    wa.ready(); wa.expand();
    const tp = wa.themeParams ?? {};
    const map: Record<string,string> = {
      '--tg-theme-bg-color':'bg_color','--tg-theme-text-color':'text_color','--tg-theme-hint-color':'hint_color',
      '--tg-theme-link-color':'link_color','--tg-theme-button-color':'button_color',
      '--tg-theme-button-text-color':'button_text_color','--tg-theme-secondary-bg-color':'secondary_bg_color',
    };
    Object.entries(map).forEach(([css,key])=>{ if(tp[key]) document.documentElement.style.setProperty(css, tp[key]); });
    wa.setHeaderColor?.(tp.bg_color ?? '#0f172a');
    wa.setBackgroundColor?.(tp.bg_color ?? '#0f172a');
  }catch{}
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
