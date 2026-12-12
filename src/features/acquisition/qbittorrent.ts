import { config } from "@/config";
let session:{cookie:string;expires:number}|undefined;
async function cookie(){if(session&&session.expires>Date.now())return session.cookie;const response=await fetch(`${config.QBITTORRENT_URL}/api/v2/auth/login`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Origin:config.QBITTORRENT_URL,Referer:`${config.QBITTORRENT_URL}/`},body:new URLSearchParams({username:config.QBITTORRENT_USERNAME,password:config.QBITTORRENT_PASSWORD}),signal:AbortSignal.timeout(5_000)}),text=await response.text();if(!response.ok||/^fails/i.test(text.trim())||!response.headers.get("set-cookie"))throw new Error("qBittorrent authentication failed");session={cookie:response.headers.get("set-cookie")?.split(";")[0]??"",expires:Date.now()+20*60_000};return session.cookie}
async function call(path:string,values?:Record<string,string>){const response=await fetch(`${config.QBITTORRENT_URL}/api/v2${path}`,{method:values?"POST":"GET",headers:{Cookie:await cookie(),...(values?{"Content-Type":"application/x-www-form-urlencoded"}:{})},body:values?new URLSearchParams(values):undefined,signal:AbortSignal.timeout(30_000)});if(!response.ok)throw new Error(`qBittorrent ${path} failed (${response.status})`);const text=await response.text();return text?JSON.parse(text):undefined}
export type Torrent={hash:string;name:string;state:string;category:string;downloaded:number;amount_left:number;progress:number;dlspeed:number;num_seeds:number;num_complete:number;availability:number;added_on:number;ratio:number;tracker:string;completion_on:number;size:number};
export const qbitTorrents=(all=false)=>call(all?'/torrents/info':`/torrents/info?category=${encodeURIComponent(config.QBITTORRENT_CATEGORY)}`) as Promise<Torrent[]>;
export const qbitTorrent=(hash:string)=>call(`/torrents/info?hashes=${encodeURIComponent(hash)}`).then(value=>(value as Torrent[])[0]);
export const qbitTransfer=()=>call("/transfer/info") as Promise<{dl_info_speed:number;dl_info_data:number;connection_status:string}>;
export async function qbitCapacity(){
  const data=await call('/sync/maindata') as {server_state:{free_space_on_disk:number};torrents:Record<string,{progress:number;amount_left:number}>};
  const incomplete=Object.values(data.torrents).filter(t=>t.progress<1);
  return {incomplete:incomplete.length,bytesLeft:incomplete.reduce((n,t)=>n+Number(t.amount_left||0),0),freeBytes:Number(data.server_state.free_space_on_disk)};
}
export const qbitPreferences=()=>call("/app/preferences") as Promise<Record<string,unknown>>;
export const setPreferences=(values:Record<string,unknown>)=>call("/app/setPreferences",{json:JSON.stringify(values)});
export const reannounce=(hash:string)=>call("/torrents/reannounce",{hashes:hash});
export const topPriority=(hashes:string[])=>hashes.length?call("/torrents/topPrio",{hashes:hashes.join("|")}):Promise.resolve();
export const forceStart=(hash:string,value:boolean)=>call("/torrents/setForceStart",{hashes:hash,value:String(value)});
export const stopTorrent=(hash:string)=>call("/torrents/stop",{hashes:hash});
export const recheckTorrent=async(hash:string)=>{await call("/torrents/recheck",{hashes:hash});await call("/torrents/start",{hashes:hash})};
export type TorrentFile={index:number;name:string;progress:number;priority:number;size:number};
export function incompleteExtras(files:TorrentFile[]){
  const audio=files.filter(f=>/\.(flac|mp3)$/i.test(f.name));
  const missing=files.filter(f=>f.priority>0&&f.progress<1);
  if(!audio.length||audio.some(f=>f.priority===0||f.progress<1)||!missing.length||missing.some(f=>!Number.isInteger(f.index)||f.index<0||!/\.(jpe?g|png|nfo|txt)$/i.test(f.name)))return [];
  return missing.map(f=>f.index);
}
export async function finishAudioPayload(hash:string):Promise<false|{skippedExtras:number;audioFiles:number}>{
  const files=await call(`/torrents/files?hash=${encodeURIComponent(hash)}`) as TorrentFile[];
  const ids=incompleteExtras(files);
  if(!ids.length)return false;
  await call('/torrents/filePrio',{hash,id:ids.join('|'),priority:'0'});
  return{skippedExtras:ids.length,audioFiles:files.filter(f=>/\.(flac|mp3)$/i.test(f.name)).length};
}
export const removeTorrent=(hash:string,files:boolean)=>call("/torrents/delete",{hashes:hash,deleteFiles:String(files)});
export const torrentTrackers=(hash:string)=>call(`/torrents/trackers?hash=${encodeURIComponent(hash)}`) as Promise<Array<{url:string;num_downloaded:number}>>;
export function releaseInfoHash(item:Record<string,unknown>){
  for(const value of [item.infoHash,item.releaseHash])if(/^[a-f\d]{40}$/i.test(String(value??"")))return String(value).toLowerCase();
  for(const value of [item.magnetUrl,item.guid,String(item.downloadUrl??'').startsWith('magnet:?')?item.downloadUrl:undefined]){const match=/btih:([a-f\d]{40})(?:[^a-f\d]|$)/i.exec(String(value??""));if(match)return match[1].toLowerCase()}
  return "";
}
export function ubuntuTorrentFromHtml(html: string, base: string) {
  const names = [...html.matchAll(/href="(ubuntu-[\d.]+-(?:desktop|live-server)-amd64\.iso\.torrent)"/g)].map(match => match[1]);
  names.sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  if (!names.length) throw new Error("Ubuntu probe torrent not found");
  return new URL(names[0], base).toString();
}
async function ubuntuTorrentUrl(){const response=await fetch("https://releases.ubuntu.com/24.04/",{signal:AbortSignal.timeout(10_000),cache:"no-store"});if(!response.ok)throw new Error("Ubuntu probe source unavailable");return ubuntuTorrentFromHtml(await response.text(),response.url)}
export async function connectivityProbe(){const category="curator-diagnostic",stale=await call(`/torrents/info?category=${category}`) as Torrent[];if(stale.length){await removeTorrent(stale.map(item=>item.hash).join("|"),true);await new Promise(resolve=>setTimeout(resolve,1_000))}const before=new Set((await call(`/torrents/info?category=${category}`) as Torrent[]).map(item=>item.hash));let hash="";try{await call("/torrents/add",{urls:await ubuntuTorrentUrl(),category,stopped:"true",dlLimit:String(1024*1024)});for(let tries=0;tries<10&&!hash;tries++){await new Promise(resolve=>setTimeout(resolve,1_000));hash=((await call(`/torrents/info?category=${category}`) as Torrent[]).find(item=>!before.has(item.hash)))?.hash??""}if(!hash)throw new Error("Diagnostic torrent was not accepted");await call("/torrents/setDownloadLimit",{hashes:hash,limit:String(1024*1024)});await topPriority([hash]);await forceStart(hash,true);const started=Date.now();let downloaded=0,seeds=0,state="unknown";while(Date.now()-started<60_000&&downloaded<5*1024*1024){await new Promise(resolve=>setTimeout(resolve,2_000));const item=(await call(`/torrents/info?hashes=${hash}`) as Torrent[])[0];if(!item)break;downloaded=item.downloaded;seeds=item.num_seeds;state=item.state;if(downloaded>0)break}return{ok:downloaded>0,downloaded,seeds,state}}finally{if(hash){await forceStart(hash,false).catch(()=>{});await stopTorrent(hash).catch(()=>{});await new Promise(resolve=>setTimeout(resolve,1_000));await removeTorrent(hash,true).catch(()=>{})}}}
