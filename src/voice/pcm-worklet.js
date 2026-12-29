// Keep capture off the UI thread. The recording context runs at 16 kHz.
class Recorder extends AudioWorkletProcessor {
  data=new Int16Array(800);
  cursor=0;
  process(inputs){
    const mono=inputs[0][0];
    if(!mono)return true;
    for(const value of mono){
      this.data[this.cursor++]=Math.round(Math.max(-1,Math.min(1,value))*32767);
      if(this.cursor===this.data.length){
        this.port.postMessage(this.data.buffer,[this.data.buffer]);
        this.cursor=0;
        this.data=new Int16Array(800);
      }
    }
    return true;
  }
}
registerProcessor("nipras-capture",Recorder);
