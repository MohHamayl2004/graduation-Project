import {SpeechGate} from "./speechGate";
import {apiRequest,API_BASE_URL} from "../services/api";
import {VoiceSound} from "./sound";

const errors={
  access:"انتهت صلاحية الاتصال. حاول مجددًا.",
  invalid:"تعذّر استقبال الصوت. جرّب التسجيل من جديد.",
  empty:"ما وصلني صوت واضح. جرّب مرة ثانية أو اكتب سؤالك.",
  timeout:"تأخّر الرد. جرّب مرة ثانية.",
  quota:"تعذّر الرد بسبب حدّ استخدام Gemini. راجع حصة المشروع والفوترة في Google AI Studio قبل إعادة المحاولة.",
  service:"خدمة Gemini لم تُكمل الرد. حاول لاحقًا.",
  configuration:"تعذّر تفعيل الصوت. راجع إعدادات Gemini على الخادم.",
  connection:"انقطع الاتصال بنبراس. تأكد من الإنترنت وحاول مرة ثانية."
};
export class Conversation {
  sound=new VoiceSound();
  state={phase:"idle",messages:[],connected:false,error:"",notice:""};
  serial=0;
  constructor(token,bridge,render){
    this.bridge=bridge;
    this.render=render;
    this.headers={Authorization:"Bearer "+token};
  }
  update(values){
    this.state={...this.state,...values};
    this.render(this.state);
  }
  // A turn can be interrupted without dropping permission or restarting the mic.
  interrupt(){
    this.serial++;
    this.inputTurn=null;
    this.sound.stop();
    this.ws?.close();
    this.ws=null;
    this.pending=false;
  }
  rest(){
    this.update({phase:this.live?"listening":"idle"});
  }
  stop(error=""){
    this.interrupt();
    this.live=null;
    this.sound.release();
    const messages=this.state.messages;
    if(error&&messages.at(-1)?.role==="user"&&!messages.at(-1).text)this.update({messages:messages.slice(0,-1)});
    this.update({live:false,phase:error?"error":"idle",connected:false,error});
  }
  async startLive(){
    if(this.live)return;
    if(this.pending||this.sound.sources.size)this.interrupt();
    const gate=this.live=new SpeechGate();
    const current=()=>this.live===gate;
    this.last="";
    if(this.prefs?.pause!==false)this.bridge.board?.pause();
    this.update({live:true,phase:"connecting",error:"",notice:""});
    this.unlock();
    try{
      await this.sound.capture(buffer=>this.listen(gate,buffer),current,()=>this.stop(errors.empty));
      if(current()&&!this.pending)this.rest();
    }catch{
      if(current())this.stop("تعذر تشغيل الميكروفون. اسمح باستخدامه من المتصفح أو اكتب سؤالك.");
    }
  }
  listen(gate,buffer){
    if(gate!==this.live)return;
    const event=gate.push(buffer,this.sound.sources.size>0);
    if(!event)return;
    if(event.start){
      const turn={queue:[],ready:false,ended:false};
      this.ask("",turn);
    }
    const turn=this.inputTurn;
    if(!turn)return;
    turn.queue.push(...event.frames);
    if(event.end){
      turn.ended=true;
      this.update({phase:"thinking"});
    }
    this.flush(turn);
  }
  flush(turn){
    if(!turn.ready||this.ws?.readyState!==1||turn!==this.inputTurn)return;
    for(const frame of turn.queue)this.ws.send(frame);
    turn.queue.length=0;
    if(turn.ended){
      this.ws.send(JSON.stringify({type:"end"}));
      this.inputTurn=null;
    }
  }
  unlock(){
    if(this.prefs.sound)this.sound.unlock().catch(()=>this.update({notice:"الصوت غير متاح. الرد رح يظهر كتابة."}));
  }
  configure(prefs){
    if(this.prefs&&(this.prefs.formal!==prefs.formal||this.prefs.voice!==prefs.voice||this.prefs.language!==prefs.language))this.stop();
    this.prefs=prefs;
    this.sound.volume(prefs);
    if(!this.sound.sources.size&&this.state.phase==="speaking")this.update({phase:this.pending?"thinking":this.live?"listening":"idle"});
  }
  append(role,text){
    const list=[...this.state.messages];
    const index=this.start+(role==="user"?0:1);
    list[index]={role,text:(list[index]?.text||"")+text};
    this.update({messages:list});
  }
  async ask(text,turn=null){
    if(!text&&!turn)return this.startLive();
    if(this.pending||this.sound.sources.size)this.interrupt();
    if(!turn)this.live?.reset();
    this.inputTurn=turn;
    const id=++this.serial,current=()=>this.serial===id;
    this.pending=true;
    if(this.prefs?.pause!==false)this.bridge.board?.pause();
    this.last=text;
    this.update({phase:turn?"recording":"connecting",error:"",notice:"",unfinished:false});
    const mic=!text;
    this.unlock();
    try{
      const {ticket}=await apiRequest("/voice/ticket",{headers:this.headers,method:"POST",signal:AbortSignal.timeout(10000)});
      if(!current())return;
      const url=new URL(API_BASE_URL+"/voice/live",location.href);
      url.protocol=url.protocol==="https:"?"wss:":"ws:";
      if(this.ws?.readyState!==1)this.ws=new WebSocket(url);
      const ws=this.ws;
      const start=()=>{
        if(!current())return;
        const history=this.state.messages.filter(m=>m.text).slice(-6);
        const page=this.bridge.current();
        ws.send(JSON.stringify({type:"begin",ticket,text,mic,prefs:this.prefs,page,history}));
        const list=this.state.messages.slice(-38);
        this.start=list.length;
        this.update({messages:[...list,{role:"user",text:text||""}],phase:mic&&!turn.ended?"recording":"thinking",connected:true});
      };
      ws.onerror=()=>{if(current())this.stop(errors.connection)};
      ws.onclose=()=>{
        if(!current())return;
        this.ws=null;
        if(this.pending)this.stop(errors.connection);
        else this.update({connected:false});
      };
      ws.onmessage=async e=>{
        if(!current())return;
        const m=JSON.parse(e.data);
        if(m.error==="idle"&&!this.pending){this.ws=null;this.update({connected:false});return}
        if(m.error==="quota"&&this.prefs.language==="en")return this.stop("Gemini usage limit reached. Check project quota and billing in Google AI Studio.");
        if(m.error)return this.stop(errors[m.error]||errors.connection);
        if(m.interrupted)this.sound.stop();
        if(m.captureEnded){
          this.inputTurn=null;
          this.live?.reset();
          this.update({phase:"thinking"});
        }
        if(m.ready&&turn){
          turn.ready=true;
          this.flush(turn);
        }
        if(m.action){
          let ok=false;
          try{
            if(["resume","repeat","previous"].includes(m.action.command)){
              this.silent=true;this.sound.stop();
              this.live=null;this.sound.release();this.update({live:false});
            }
            ok=await this.bridge.execute(m.action);
          }catch{}
          if(current()&&ws.readyState===1)ws.send(JSON.stringify({type:"ack",id:m.id,ok:!!ok}));
        }
        if(m.heard&&mic)this.append("user",m.heard);
        if(m.report)this.report=m.report;
        if(m.text)this.append("assistant",m.text);
        if(m.audio&&!this.silent&&this.prefs.sound&&this.prefs.volume){
          try{
            const played=this.sound.play(m.audio,this.prefs,()=>{
              if(current())this.update({phase:this.pending?"thinking":this.live?"listening":"idle"});
            });
            if(played)this.update({phase:"speaking"});
            else this.update({notice:"الرد متاح كتابة فقط حاليًا."});
          }catch{this.update({notice:"تعذر تشغيل الصوت. تابع الرد كتابة."})}
        }
        if(m.done){
          if(m.unfinished||m.interrupted)this.update({unfinished:true});
          if(mic&&!this.state.messages[this.start]?.text)this.append("user",this.prefs.language==="en"?"Voice message":"رسالة صوتية");
          if(this.report)this.append("assistant","\n\n"+this.report);
          this.pending=false;
          if(!this.state.messages[this.start+1]?.text&&!this.sound.sources.size)return this.stop(errors.empty);
          if(!this.sound.sources.size)this.rest();
        }
      };
      this.report="";
      this.silent=false;
      if(ws.readyState===1)start();else ws.onopen=start;
    }catch(e){if(current())this.stop(e.status?e.message:errors.connection)}
  }
}
