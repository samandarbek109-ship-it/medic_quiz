import axios from 'axios';
import { getInitData } from './telegram';
const API = import.meta.env.VITE_API_URL || '/api';
export const api = axios.create({ baseURL: API, timeout: 15000 });
api.interceptors.request.use(c=>{ c.headers['Authorization'] = `Bearer ${localStorage.getItem('access_token')||''}`; c.headers['X-Telegram-Init-Data'] = getInitData(); return c; });
export async function loginWithTelegram(){
  const initData = getInitData();
  try{ const r = await api.post('/auth/telegram', { initData }); localStorage.setItem('access_token', r.data.access_token); localStorage.setItem('refresh_token', r.data.refresh_token); return r.data.user; }
  catch{ // demo mode
    return { telegram_id: 123456789, username:'jasur_k', first_name:'Jasur', last_name:'Karimov', photo_url:'https://i.pravatar.cc/100?img=12', role:'student' };
  }
}
export const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';
