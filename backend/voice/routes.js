import {Router} from "express";
import mongoose from "mongoose";
import {randomUUID} from "node:crypto";
import asyncHandler from "../middleware/asyncHandler.js";

export const Preferences=mongoose.model("VoicePreferences",new mongoose.Schema({
  owner:{type:mongoose.Schema.Types.ObjectId,unique:true},language:String,voice:String,sound:Boolean,volume:Number,hidden:Boolean,options:mongoose.Schema.Types.Mixed
}));
const defaults={language:"ar",voice:"Puck",sound:true,volume:.8,hidden:false};
export function preferences(v){
  if(!v||!["ar","en"].includes(v.language)||!["Puck","Kore"].includes(v.voice)||
    !Number.isFinite(v.volume)||v.volume<0||v.volume>1||typeof v.sound!=="boolean"||typeof v.hidden!=="boolean")return null;
  return Object.fromEntries(Object.keys(defaults).map(k=>[k,v[k]]));
}
export const enabled=()=>process.env.NIPRAS_VOICE_ENABLED==="true"&&!!process.env.GEMINI_API_KEY?.trim();
const tickets=new Map(),limits=new Map();
export function consume(ticket){
  const value=tickets.get(ticket);
  tickets.delete(ticket);
  return value?.expires>Date.now()?value.user:null;
}
const router=Router();
router.use((req,res,next)=>req.user.role==="student"?next():res.status(403).json({message:"للطلاب فقط"}));
router.get("/",asyncHandler(async(req,res)=>{
  const prefs=await Preferences.findOne({owner:req.user._id}).lean();
  res.json({prefs:preferences({...defaults,...prefs})||defaults,enabled:enabled()});
}));
router.put("/",asyncHandler(async(req,res)=>{
  const prefs=preferences(req.body);
  if(!prefs)return res.status(400).json({message:"إعدادات غير صالحة"});
  await Preferences.updateOne({owner:req.user._id},{$set:prefs},{upsert:true});
  res.json({ok:true});
}));
// One short-lived grant for each turn. No bearer token in URLs or WebSocket logs.
router.post("/ticket",(req,res)=>{
  if(!enabled())return res.status(503).json({message:"مساعد نبراس غير مفعّل على الخادم حاليًا."});
  const id=String(req.user._id);
  if(!limits.has(id)){
    limits.set(id,0);
    setTimeout(()=>limits.delete(id),3600000).unref();
  }
  if(limits.get(id)>=30)return res.status(429).json({message:"وصلت لحد المساعد خلال الساعة. جرّب لاحقًا."});
  limits.set(id,limits.get(id)+1);
  const ticket=randomUUID();
  tickets.set(ticket,{user:req.user,expires:Date.now()+15000});
  setTimeout(()=>tickets.delete(ticket),15000).unref();
  res.json({ticket});
});
export default router;
