import axios from 'axios';
import { getInitData } from './telegram';
const API = import.meta.env.VITE_API_URL || '/api';
export const api = axios.create({ baseURL: API, timeout: 15000 });
api.interceptors.request.use(c=>{ c.headers['Authorization'] = `Bearer ${localStorage.getItem('access_token')||''}`; c.headers['X-Telegram-Init-Data'] = getInitData(); return c; });
const DEMO_USER = { telegram_id: 123456789, username:'jasur_k', first_name:'Jasur', last_name:'Karimov', photo_url:'https://i.pravatar.cc/100?img=12', role:'student' };

// Backend manzili berilmagan bo'lsa (statik demo deploy) — so'rovsiz demo rejim
const HAS_BACKEND = !!import.meta.env.VITE_API_URL;

export async function loginWithTelegram(){
  const initData = getInitData();
  if (!HAS_BACKEND) return DEMO_USER;
  try{ const r = await api.post('/auth/telegram', { initData }); localStorage.setItem('access_token', r.data.access_token); localStorage.setItem('refresh_token', r.data.refresh_token); return r.data.user; }
  catch{ // demo mode
    return DEMO_USER;
  }
}
export const socketUrl = import.meta.env.VITE_SOCKET_URL || 'http://localhost:4000';
export const hasBackend = HAS_BACKEND;
