import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { z } from 'zod';
import { verifyTelegramInitData } from './lib/telegramAuth';
import { auth, requireRole } from './middleware/auth';

const app=express(); const http=createServer(app); const io=new Server(http,{cors:{origin:'*'}});
app.use(cors()); app.use(express.json());
app.use('/api', rateLimit({windowMs:15*60*1000,max:300}));
const JWT_SECRET=process.env.JWT_SECRET||'dev-secret-change-me';
const BOT_TOKEN=process.env.BOT_TOKEN||'';

// POST /api/auth/telegram — verify initData → JWT
app.post('/api/auth/telegram', async (req,res)=>{
  try{
    const {initData}=req.body; if(!initData) return res.status(400).json({error:'initData required'});
    const {user}=verifyTelegramInitData(initData,BOT_TOKEN);
    // TODO: upsert user via Prisma (telegram_id, username, first_name...)
    const payload={telegram_id:user.id,username:user.username,first_name:user.first_name,role:'student'};
    const access_token=jwt.sign(payload,JWT_SECRET,{expiresIn:'15m'});
    const refresh_token=jwt.sign(payload,JWT_SECRET,{expiresIn:'30d'});
    res.json({access_token,refresh_token,user:payload});
  }catch(e:any){ res.status(401).json({error:e.message}); }
});

// Lessons (sequential unlocking)
app.get('/api/lessons', auth, async (req,res)=>{ res.json({message:'Lessons list — Prisma: Lesson + UserProgress with sequential unlock logic'}); });
app.post('/api/lessons/:id/complete', auth, async (req,res)=>{ res.json({message:'Complete lesson → check tasks → unlock next'}); });

// Live + attendance
app.post('/api/live/:id/join', auth, async (req,res)=>{ res.json({message:'Zoom join → attendance joined_at'}); });
app.post('/api/live/:id/leave', auth, async (req,res)=>{ res.json({message:'Leave → duration_minutes, status: present/late/absent'}); });
app.post('/api/webhooks/zoom', async (req,res)=>{ res.json({ok:true}); }); // Zoom webhook

// Tests (single-attempt, shuffle server-side)
app.get('/api/tests/:id', auth, async (req,res)=>{ res.json({message:'Shuffled questions, timer, no retake'}); });
app.post('/api/tests/:id/submit', auth, async (req,res)=>{ res.json({message:'Score + stars (late penalty)'}); });

// Recitations
app.post('/api/recitations', auth, async (req,res)=>{ res.json({message:'Presigned S3/R2 upload URL'}); });

// Proctoring
app.post('/api/proctoring/log', auth, async (req,res)=>{ res.json({message:'Log event; if warnings>=3 → auto-finish + flag teacher'}); });

// Chat (Socket.io)
io.on('connection',s=>{ s.on('join',(room:string)=>s.join(room)); s.on('message',(m:any)=>io.to(m.room).emit('message',m)); s.on('read',(m:any)=>io.to(m.room).emit('read',m)); });

// Payments
app.post('/api/payments/receipt', auth, async (req,res)=>{ res.json({message:'Receipt upload → admin approval'}); });
app.post('/api/webhooks/payments', async (req,res)=>{ res.json({ok:true}); }); // Click/Payme/Uzum

// Teacher / Admin
app.get('/api/teacher/review-queue', auth, requireRole('teacher','admin'), (req,res)=>res.json({message:'Pending recitations/tasks'}));
app.get('/api/admin/analytics', auth, requireRole('admin'), (req,res)=>res.json({message:'Global analytics'}));
app.patch('/api/admin/users/:id', auth, requireRole('admin'), (req,res)=>res.json({message:'Role/block/group management'}));

app.get('/health',(_,res)=>res.json({ok:true,service:'twa-lms-backend'}));
http.listen(process.env.PORT||4000,()=>console.log('Backend on 4000'));
