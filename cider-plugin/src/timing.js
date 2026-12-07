// Lyric timing for the site, without the lyrics. Apple Music serves timed lyrics as TTML; this
// reads only the timestamps out of it (when each line starts and ends, and each word where Apple
// times words) and throws the text away. The site lays its own lyric text over these times, so
// Apple's licensed lyric text never leaves Cider.
import {v3,useMusicKit} from '@ciderapp/pluginkit';

// TTML clock values: "12.3", "1:02.345", "00:01:02.345", or "12.3s".
export function seconds(value){
  if(typeof value!=='string'||!value)return NaN;
  const v=value.trim().replace(/s$/,'');
  const parts=v.split(':').map(Number);
  if(parts.some(n=>!Number.isFinite(n)))return NaN;
  return parts.reduce((total,n)=>total*60+n,0);
}
const round=n=>Math.round(n*1000)/1000;

// Lines as {t, e, w?}: w is a list of [start, end] per word. Syllables that run together with no
// space between them belong to one word. Background-vocal spans are left out.
export function timingFromTtml(xml){
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.querySelector('parsererror'))return [];
  const lines=[];
  for(const p of doc.getElementsByTagName('p')){
    const t=seconds(p.getAttribute('begin')),e=seconds(p.getAttribute('end'));
    if(!Number.isFinite(t))continue;
    const words=[];let open=null;
    for(const node of p.childNodes){
      if(node.nodeType===3){if(/\s/.test(node.nodeValue))open=null;continue}
      if(node.nodeType!==1||node.localName!=='span'||/bg/.test(node.getAttribute('ttm:role')||''))continue;
      const s=seconds(node.getAttribute('begin')),f=seconds(node.getAttribute('end'));
      if(!Number.isFinite(s)||!Number.isFinite(f))continue;
      if(open)open[1]=round(f);else{open=[round(s),round(f)];words.push(open)}
      if(/\s$/.test(node.textContent||''))open=null;
    }
    lines.push({t:round(t),e:Number.isFinite(e)?round(e):round(t+4),...(words.length&&{w:words})});
    if(lines.length>=400)break;
  }
  return lines.sort((a,b)=>a.t-b.t);
}

function catalogId(item){
  const a=item?.attributes||{};
  const id=a.playParams?.catalogId||item?.id||a.playParams?.id;
  return /^\d+$/.test(String(id||''))?String(id):null;
}
function storefront(){
  try{return useMusicKit()?.storefrontId||'us'}catch{return 'us'}
}

// Word-timed lyrics first, then line-timed. Null when Apple has no timed lyrics for the song.
export async function fetchTiming(item){
  const id=catalogId(item);
  if(!id)return null;
  const sf=storefront();
  for(const kind of ['syllable-lyrics','lyrics']){
    try{
      const response=await v3(`/v1/catalog/${sf}/songs/${id}/${kind}`);
      const ttml=response?.data?.data?.[0]?.attributes?.ttml||response?.data?.[0]?.attributes?.ttml;
      if(typeof ttml!=='string')continue;
      const lines=timingFromTtml(ttml);
      if(lines.length)return lines;
    }catch{}
  }
  return null;
}
