function parseSubs(raw){
 const cues=[];
 const time=/^(?:(\d+):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?$/;
 function seconds(s){
   const m=time.exec((s||'').trim());
   if(!m||+m[2]>59||+m[3]>59)return NaN;
   return +(m[1]||0)*3600 + +m[2]*60 + +m[3] + (m[4]?Number('0.'+m[4]):0);
 }
 function cleanText(lines){
   return lines.join('\n').replace(/\{\\an\d+\}/g,'').replace(/<\/?font\b[^>]*>/gi,'').trim();
 }
 const lines=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/[\u00A0\u200B\uFEFF]/g,' ').split('\n');
 let i=0;
 while(i<lines.length){
   const line=lines[i].trim();
   if(!line||/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(line)){
     if(/^(NOTE|STYLE|REGION)(\s|$)/.test(line)){
       while(i<lines.length&&lines[i].trim())i++;
     }
     i++;
     continue;
   }
   if(!line.includes('-->')){i++;continue}
   const arrowIdx=line.indexOf('-->');
   const a=line.slice(0,arrowIdx).trim();
   const b=line.slice(arrowIdx+3).trim().split(/\s+/)[0];
   const start=seconds(a),end=seconds(b);
   i++;
   const body=[];
   while(i<lines.length){
     const cur=lines[i].trim();
     if(!cur)break;
     if(cur.includes('-->'))break;
     if(/^\d+$/.test(cur)&&i+1<lines.length&&lines[i+1].includes('-->'))break;
     body.push(lines[i]);
     i++;
   }
   const text=cleanText(body);
   if(Number.isFinite(start)&&Number.isFinite(end)&&end>start&&text)cues.push([start,end,text]);
 }
 if(!cues.length)throw Error('No valid cues. Choose a UTF-8 SRT or VTT file.');
 return cues;
}
