export const PROFILE_STORAGE_KEY='footstep-ipad-preview:mqtt-profile:v1';

export function normalizeConnectionProfile(profile) {
  if(!profile || typeof profile!=='object') throw new Error('接続設定を読み取れません。');
  for(const field of ['endpoint','username','password','topic']) {
    if(typeof profile[field]!=='string') throw new Error('接続設定の形式が正しくありません。');
  }
  const url=new URL(profile.endpoint.trim());
  if(url.protocol!=='wss:' || url.username || url.password || url.hash) throw new Error('保存する接続先は wss:// のURLを指定してください。');
  const topic=profile.topic.trim();
  if(!topic || /[+#\u0000]/.test(topic)) throw new Error('トピックにワイルドカードは使えません。');
  return {endpoint:url.href,username:profile.username,password:profile.password,topic};
}

export function loadConnectionProfile(storage) {
  try {
    const saved=JSON.parse(storage.getItem(PROFILE_STORAGE_KEY));
    if(saved?.version!==1 || saved.autoConnect!==true) return null;
    return normalizeConnectionProfile(saved.profile);
  } catch {return null;}
}
export function saveConnectionProfile(storage,profile) {
  const normalized=normalizeConnectionProfile(profile);
  storage.setItem(PROFILE_STORAGE_KEY,JSON.stringify({version:1,autoConnect:true,profile:normalized}));
  return normalized;
}
export function forgetConnectionProfile(storage) {storage.removeItem(PROFILE_STORAGE_KEY);}
