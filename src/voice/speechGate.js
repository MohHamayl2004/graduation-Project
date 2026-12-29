// 50 ms, 16 kHz mono frames. Retain the onset locally while filtering ambient noise.
export class SpeechGate {
  noise=.002;
  reset(){
    this.frames=[];
    this.hits=this.quiet=this.length=0;
    this.active=false;
  }
  constructor(){this.reset()}
  push(buffer,playing){
    const pcm=new Int16Array(buffer);
    let sum=0;
    for(const v of pcm)sum+=v*v;
    const rms=Math.sqrt(sum/pcm.length)/32768;
    const threshold=Math.max(playing ? .023 : .009,this.noise*(playing?4:2.8));
    if(!this.active){
      this.frames.push(buffer);
      if(this.frames.length>7)this.frames.shift();
      if(rms>threshold)this.hits++;
      else{
        this.hits=Math.max(0,this.hits-1);
        if(!playing)this.noise=.95*this.noise+.05*Math.min(rms,.025);
      }
      if(this.hits<(playing?3:2))return;
      this.active=true;
      this.length=this.frames.length;
      return {start:true,frames:this.frames.splice(0)};
    }
    this.quiet=rms>threshold*.66?0:this.quiet+1;
    // Leave room for pauses inside a sentence and for the server's 45 s hard cap.
    const end=++this.length>=840||this.quiet>=23;
    if(end)this.reset();
    return {frames:[buffer],end};
  }
}
