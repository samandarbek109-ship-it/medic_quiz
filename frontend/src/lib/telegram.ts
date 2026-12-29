// Telegram WebApp SDK wrapper — @twa-dev/sdk + WebApp fallback
declare global { interface Window { Telegram?: any } }
export interface TgUser { id:number; first_name:string; last_name?:string; username?:string; photo_url?:string; language_code?:string }
export function getWebApp(){ return window.Telegram?.WebApp }
export function initTelegram(){
  const wa = getWebApp(); if(!wa) return null;
  try{ wa.ready(); wa.expand(); wa.setHeaderColor?.('#0f172a'); wa.setBackgroundColor?.('#0f172a'); }catch{}
  return wa;
}
export function getTgUser(): TgUser | null {
  const wa = getWebApp(); const u = wa?.initDataUnsafe?.user; if(u) return u;
  // Demo fallback (browser preview)
  return { id: 123456789, first_name: 'Jasur', last_name: 'Karimov', username: 'jasur_k', photo_url: 'https://i.pravatar.cc/100?img=12' };
}
export function getInitData(): string { return getWebApp()?.initData ?? 'demo-init-data' }
export function haptic(type: 'light'|'medium'|'heavy'|'success'|'error'|'warning' = 'light'){
  try{ getWebApp()?.HapticFeedback?.impactOccurred?.(type); getWebApp()?.HapticFeedback?.notificationOccurred?.(type==='light'?'success':type); }catch{}
}
export function showBackButton(show:boolean, onClick?:()=>void){ const wa=getWebApp(); if(!wa) return; try{ if(show){ wa.BackButton.show(); if(onClick) wa.BackButton.onClick(onClick); } else wa.BackButton.hide(); }catch{} }
export function showMainButton(text:string, onClick:()=>void, opts?:{color?:string; disabled?:boolean}){ const wa=getWebApp(); if(!wa) return; try{ wa.MainButton.setText(text); if(opts?.color) wa.MainButton.setParams({color:opts.color}); if(opts?.disabled) wa.MainButton.disable(); else wa.MainButton.enable(); wa.MainButton.show(); wa.MainButton.onClick(onClick); }catch{} }
export function hideMainButton(){ try{ getWebApp()?.MainButton?.hide(); }catch{} }
export function popup(msg:string, buttons?:any[]){ try{ getWebApp()?.showPopup?.({message:msg, buttons: buttons ?? [{type:'ok'}]}); }catch{ alert(msg); } }
export function confirmPopup(msg:string, onOk:()=>void){ try{ const wa=getWebApp(); if(wa?.showConfirm) wa.showConfirm(msg, onOk); else if(window.confirm(msg)) onOk(); }catch{ if(window.confirm(msg)) onOk(); } }
