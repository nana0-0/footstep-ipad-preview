// Retries establish a fresh session; movement and contacts are never replayed.
export class ConnectionRecovery {
  constructor({connect,disconnect,onRetry=()=>{},later=(fn,ms)=>globalThis.setTimeout(fn,ms),cancel=id=>globalThis.clearTimeout(id)}) {
    Object.assign(this,{connect,disconnect,onRetry,later,cancel});
    this.enabled=false;this.timer=null;this.attempt=0;
  }
  clear() {if(this.timer!==null)this.cancel(this.timer);this.timer=null;}
  start() {this.stop();this.enabled=true;this.attempt=0;this.tryConnect();}
  tryConnect() {
    if(!this.enabled)return;
    this.clear();
    // Covers a broker that connects but never acknowledges the subscription.
    this.timer=this.later(()=>{this.timer=null;this.disconnect();this.failed();},15000);
    try {this.connect();} catch {this.disconnect();this.failed();}
  }
  connected() {if(!this.enabled)return;this.clear();this.attempt=0;}
  failed() {
    if(!this.enabled)return;
    this.clear();
    const delay=Math.min(30000,2000*2**Math.min(this.attempt++,4));
    this.onRetry(delay);
    this.timer=this.later(()=>{this.timer=null;this.tryConnect();},delay);
  }
  retryNow() {if(this.enabled){this.disconnect();this.tryConnect();}}
  stop() {this.enabled=false;this.clear();}
}
