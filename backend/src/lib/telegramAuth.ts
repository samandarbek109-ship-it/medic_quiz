import crypto from 'crypto';
// Telegram initData verification: HMAC-SHA256 with BOT_TOKEN, auth_date check (24h)
export function verifyTelegramInitData(initData: string, botToken: string){
  const params = new URLSearchParams(initData);
  const hash = params.get('hash'); if(!hash) throw new Error('Missing hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256','WebAppData').update(botToken).digest();
  const computed = crypto.createHmac('sha256',secret).update(dataCheckString).digest('hex');
  if(computed!==hash) throw new Error('Invalid hash');
  const authDate = Number(params.get('auth_date')); const now = Math.floor(Date.now()/1000);
  if(now-authDate>86400) throw new Error('initData expired');
  const user = JSON.parse(params.get('user')||'{}');
  return { user, auth_date: authDate };
}
