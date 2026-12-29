export class VoiceSound {
  sources=new Set();
  samples=new Float32Array(512);
  async unlock(){
    if(!this.out){
      const out=this.out=new AudioContext();
      this.gain=out.createGain();
      this.meter=out.createAnalyser();
      this.meter.fftSize=this.samples.length;
      this.gain.connect(this.meter).connect(out.destination);
    }
    if(this.out.state!=="running")await this.out.resume();
  }
  volume(prefs){
    if(this.gain)this.gain.gain.value=prefs.sound?prefs.volume:0;
    if(!prefs.sound||!prefs.volume)this.stop();
  }
  energy(){
    if(!this.sources.size||!this.gain.gain.value||this.out.state!=="running")return 0;
    this.meter.getFloatTimeDomainData(this.samples);
    let power=0;
    for(const v of this.samples)power+=v*v;
    return Math.min(1,Math.max(0,Math.sqrt(power/this.samples.length)-.003)*9);
  }
  play(data,prefs,onEnd){
    if(!prefs.sound||!prefs.volume||this.out?.state!=="running")return false;
    this.volume(prefs);
    const raw=new Int16Array(Uint8Array.from(atob(data),x=>x.charCodeAt(0)).buffer);
    const buffer=this.out.createBuffer(1,raw.length,24000);
    const samples=buffer.getChannelData(0);
    for(let i=0;i<raw.length;i++)samples[i]=raw[i]/32768;
    const source=this.out.createBufferSource();
    source.buffer=buffer;
    source.connect(this.gain);
    this.sources.add(source);
    source.onended=()=>{
      source.disconnect();
      this.sources.delete(source);
      if(!this.sources.size)onEnd();
    };
    const start=Math.max(this.next||0,this.out.currentTime);
    source.start(start);
    this.next=start+buffer.duration;
    return true;
  }
  stop(){
    for(const s of this.sources){s.onended=null;s.stop();s.disconnect()}
    this.sources.clear();
    this.next=0;
  }
  async capture(send,current,onEnded){
    const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
    if(!current()){stream.getTracks().forEach(t=>t.stop());return}
    this.stream=stream;
    stream.getAudioTracks()[0].onended=()=>{if(current())onEnded()};
    const input=this.input=new AudioContext({sampleRate:16000});
    await input.audioWorklet.addModule(new URL("./pcm-worklet.js",import.meta.url));
    if(!current())return;
    await input.resume();
    if(!current())return;
    const processor=this.processor=new AudioWorkletNode(input,"nipras-capture");
    processor.port.onmessage=e=>{if(current()&&this.processor===processor)send(e.data)};
    input.createMediaStreamSource(stream).connect(processor).connect(input.destination);
  }
  release(){
    this.stream?.getTracks().forEach(t=>t.stop());
    if(this.processor)this.processor.port.onmessage=null;
    this.processor?.disconnect();
    this.processor=this.stream=null;
    this.input?.close().catch(()=>{});
    this.input=null;
  }
  dispose(){this.stop();this.release();this.out?.close().catch(()=>{});this.out=null}
}
