// This module contains no endpoint credentials. Settings come from the staff profile.
export class HapticLink {
  constructor({createClient,onState = ()=>{},onError = ()=>{},now = ()=>performance.now(),every = (callback,delay)=>globalThis.setInterval(callback,delay),cancel = timer=>globalThis.clearInterval(timer),makeRun = ()=>crypto.randomUUID().replaceAll('-','')}) {
    Object.assign(this,{createClient,onState,onError,now,every,cancel,makeRun});
    this.client = null; this.ready = false; this.timer = null; this.pending = new Set();
  }
  connect({endpoint,username,password,topic='footstep'},secure = true) {
    const url = new URL(endpoint);
    if(!['ws:','wss:'].includes(url.protocol) || (secure && url.protocol !== 'wss:')) throw new Error('HTTPSの画面では wss:// の接続先が必要です。');
    if(!topic || /[+#\u0000]/.test(topic)) throw new Error('トピックにワイルドカードは使えません。');
    this.disconnect();
    this.topic = topic; this.run = this.makeRun(); this.sequence = 0; this.lastReply = this.now();
    this.onState('connecting');
    const client = this.createClient(url.href, {
      username:username || undefined,password:password || undefined,
      clientId:`footstep-web-${this.run.slice(0,12)}`,protocolVersion:4,
      clean:true,reconnectPeriod:0,queueQoSZero:false,connectTimeout:10000,keepalive:5,
      will:{topic,payload:'STOP',qos:0,retain:false}
    });
    this.client = client;
    client.on('connect',()=>{
      if(this.client !== client) return;
      this.onState('waiting'); this.lastReply = this.now();
      client.subscribe('footstep/latency/v1/reply',{qos:0},(error,granted)=>{
        if(this.client !== client) return;
        if(error || granted?.some(item=>item.qos===128)) {
          const detail=error?.message || 'サーバーが購読を拒否しました（SUBACK 128）';
          this.fail(new Error(`Arduino応答トピックを購読できません：${detail}`));return;
        }
        this.ping();
        this.timer = this.every(()=>{
          if(this.now() - this.lastReply > 8000) {this.fail(new Error('Arduinoから応答がありません。電源・Wi-Fi・接続先を確認してください。'));return;}
          this.ping();
        },2500);
      });
    });
    client.on('message',(topic,data,packet)=>{
      if(this.client !== client || topic !== 'footstep/latency/v1/reply' || packet?.retain) return;
      const fields = data.toString().split(',');
      if(fields.length !== 5 || fields[0] !== 'SYNC' || fields[1] !== this.run || !this.pending.has(Number(fields[2])) || !/^[a-f0-9]{16}$/.test(fields[3]) || !/^\d+$/.test(fields[4])) return;
      this.pending.delete(Number(fields[2])); this.lastReply = this.now();
      if(!this.ready) {this.ready = true;this.onState('connected');}
    });
    client.on('error',error=>{if(this.client===client)this.fail(error);});
    client.on('close',()=>{if(this.client===client)this.fail(new Error('MQTT接続が切れました。'));});
  }
  ping() {
    if(!this.client?.connected) return;
    const sequence = ++this.sequence;
    this.pending.add(sequence);
    while(this.pending.size > 8) this.pending.delete(this.pending.values().next().value);
    this.client.publish(this.topic,`SYNC,${this.run},${sequence}`,{qos:0,retain:false});
  }
  send(payload) {
    if(!this.ready || !this.client?.connected || !['START','STOP','LEFT','RIGHT'].includes(payload)) return false;
    const client=this.client;
    client.publish(this.topic,payload,{qos:0,retain:false},error=>{if(error && this.client===client)this.fail(error);});
    return true;
  }
  disconnect() {
    const client = this.client;
    this.client = null; this.ready = false;
    if(this.timer !== null) this.cancel(this.timer);
    this.timer = null; this.pending.clear();
    if(client?.connected) client.publish(this.topic,'STOP',{qos:0,retain:false});
    client?.end(false);
    this.onState('disconnected');
  }
  fail(error) { this.disconnect(); this.onError(error); }
}
