import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
export function auth(req:Request,res:Response,next:NextFunction){
  const h=req.headers.authorization||''; const token=h.replace('Bearer ','');
  if(!token) return res.status(401).json({error:'No token'});
  try{ (req as any).user=jwt.verify(token,process.env.JWT_SECRET||'dev-secret'); next(); }catch{ return res.status(401).json({error:'Invalid token'}); }
}
export function requireRole(...roles:string[]){ return (req:Request,res:Response,next:NextFunction)=>{ const r=(req as any).user?.role; if(!roles.includes(r)) return res.status(403).json({error:'Forbidden'}); next(); }; }
