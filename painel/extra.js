/* Painel LBB — recursos de trabalho: histórico de contatos, mensagem pronta, Hoje, Agenda, Números, viagem, pós-show.
   Registros ("eventos") ficam: (1) neste aparelho, (2) no arquivo cifrado do GitHub se D.sync existir, (3) base vinda do Claude em D.eventos. */
(function(){
const ISO=x=>{const d=new Date(x);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const TODAY=()=>ISO(Date.now()); /* data local: toISOString virava o dia às 21h */
const fmt=d=>d?d.split('-').reverse().join('/'):'';
const sDt=e=>e.data||e.d||'';
const days=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5);
const NOME={lorenzo:'Lorenzo Dreis',thiago:'Thiago',levy:'Levy',cesar:'Cesar'};
const TIPOS={presenca:'Presença (comentário/curtida)',contato:'Contato enviado',resposta:'Resposta da casa',show:'Show marcado',posshow:'Pós-show',nota:'Nota'};
const CANAIS=['WhatsApp','E-mail','Instagram DM','Instagram comentário','Telefone','Pessoalmente'];
let EV=[],SH=null,syncState='local';

/* ---------- armazenamento ---------- */
const b64e=u=>btoa(String.fromCharCode(...new Uint8Array(u)));
async function key(){const s=JSON.parse(sessionStorage.getItem('lbb-k')||'null');return crypto.subtle.importKey('raw',b64(s[1]).slice(0,32),'AES-GCM',false,['encrypt','decrypt'])}
async function enc(obj){const iv=crypto.getRandomValues(new Uint8Array(12));const d=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(JSON.stringify(obj)));return{iv:b64e(iv),data:b64e(d)}}
async function dec(o){const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(o.iv)},await key(),b64(o.data));return JSON.parse(new TextDecoder().decode(p))}
const merge=(...ls)=>{const m=new Map();ls.flat().forEach(e=>{if(e&&e.id&&(!m.has(e.id)||(e.v||0)>=(m.get(e.id).v||0)))m.set(e.id,e)});return[...m.values()].sort((a,b)=>(a.d+a.id).localeCompare(b.d+b.id))};
const LV=()=>EV.filter(e=>!e.x);
const local=()=>{try{return JSON.parse(localStorage.getItem('lbb-ev')||'[]')}catch(e){return[]}};
const gh=p=>`https://api.github.com/repos/${D.sync.repo}/contents/${D.sync.path||'eventos.enc.json'}`;
let REM=new Map(),PEND=new Map(),pullOk=false;const SEEN=new Map();
const see=l=>{l.forEach(e=>{if(e&&e.id)SEEN.set(e.id+'|'+(e.v||0),e)});return l};
/* só guarda a versão (SH) depois de decifrar: arquivo ilegível nunca é sobrescrito */
async function pull(){pullOk=false;
 if(!D.sync||!D.sync.token){syncState='local';return[]}
 try{const hd={Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'},r=await fetch(gh(),{headers:hd,cache:'no-store'});
  if(r.status===404){SH=null;REM=new Map();syncState='ok';pullOk=true;return[]}
  if(!r.ok)throw new Error('gh '+r.status);
  const j=await r.json();let c=j.content;
  if(!c&&j.git_url){const g=await fetch(j.git_url,{headers:hd,cache:'no-store'});if(!g.ok)throw new Error('gh '+g.status);c=(await g.json()).content} /* acima de 1 MB */
  const l=await dec(JSON.parse(decodeURIComponent(escape(atob(c.replace(/\n/g,''))))));if(!Array.isArray(l))throw new Error('formato');
  SH=j.sha;REM=new Map(l.map(e=>[e.id,e]));syncState='ok';pullOk=true;return see(l)}
 catch(e){syncState='erro';return[]}}
/* duas pessoas no mesmo registro: junta campo a campo; no mesmo campo vale o último */
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function rebase(){PEND.forEach((p,id)=>{const r=REM.get(id);if(!p.base||!r||r.v===p.base.v||same(r,p.e))return;
 const m={...r};new Set([...Object.keys(p.base),...Object.keys(p.e)]).forEach(k=>{if(k!=='v'&&!same(p.e[k],p.base[k])){if(p.e[k]===undefined)delete m[k];else m[k]=p.e[k]}});
 m.v=Math.max(Date.now(),(r.v||0)+1);PEND.set(id,{base:r,e:m});see([m]);EV=merge(EV.filter(x=>x.id!==id),[m])})}
const unsent=()=>{const base=new Map((D.eventos||[]).map(e=>[e.id,e.v||0]));return EV.some(e=>{const r=REM.get(e.id);return r?(e.v||0)>(r.v||0):base.get(e.id)!==(e.v||0)})};
async function push(tries=4){
 localStorage.setItem('lbb-ev',JSON.stringify(EV));
 if(!D.sync||!D.sync.token){syncState='local';badge();return}
 try{
  if(!pullOk){const l=await pull();if(!pullOk){badge();return}EV=merge(EV,l);rebase();localStorage.setItem('lbb-ev',JSON.stringify(EV))}
  const snap=EV,body=JSON.stringify({message:'painel: '+user+' '+new Date().toISOString(),content:btoa(unescape(encodeURIComponent(JSON.stringify(await enc(snap))))),sha:SH||undefined});
  const r=await fetch(gh(),{method:'PUT',headers:{Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'},body});
  if(r.ok){SH=(await r.json()).content.sha;REM=new Map(snap.map(e=>[e.id,e]));syncState='ok';snap.forEach(e=>{const p=PEND.get(e.id);if(p&&p.e.v===e.v)PEND.delete(e.id)})}
  else if((r.status===409||r.status===422)&&tries>0){pullOk=false;return push(tries-1)}
  else syncState='erro'}
 catch(e){syncState='erro'}
 badge()}
/* cadastros do Jarvis: arquivos novos em D.sync.entradas (pasta e/), cifrados com a chave de dados. O painel copia para os registros normais;
   o id fixo impede duplicar e a versão mais nova (edição feita aqui) sempre vence. Só entram os tipos e campos abaixo. */
const JVF={contato:['canal','com','txt','prox'],status:['val'],show:['local','data','hora','form','sit','txt','canal','prox'],nota:['show','txt'],indisp:['data','ate','txt']},JVX=new Set();
const JVD=/^\d{4}-\d\d-\d\d$/,JVI=/^jv-\d{17}-[a-z0-9]{6}$/;
function jvOk(e,id){const F=e&&JVF[e.t];if(!F||e.id!==id+(e.t==='status'?'-s':'')||e.via!=='jarvis'||!NOME[e.quem]||(e.t!=='indisp'&&e.quem!=='lorenzo')||typeof e.v!=='number'||e.v>Date.now()+36e5||!JVD.test(e.d))return null;
 const o={id:e.id,t:e.t,d:e.d,casa:String(e.casa),quem:e.quem,por:'lorenzo',via:'jarvis',v:e.v};
 for(const k of F){if(e[k]==null)continue;if(typeof e[k]!=='string'||e[k].length>2000)return null;o[k]=e[k]}
 for(const k of['data','ate','prox'])if(o[k]&&!JVD.test(o[k]))return null;
 if(o.casa!=='-'&&!casaOf(o))return null;if(o.hora&&!/^\d\d:\d\d$/.test(o.hora))return null;
 if(o.t==='show'&&(!o.data||!SITS.includes(o.sit)))return null;if(o.t==='indisp'&&!o.data)return null;
 if(o.t==='status'&&!STATUS.includes(o.val))return null;return o}
async function inbox(){const R=D.sync&&D.sync.entradas;if(!R||!pullOk)return;const U='https://api.github.com/repos/'+R+'/git/',hd={Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'};
 const ler=async s=>{const r=await fetch(U+'blobs/'+s,{headers:hd});if(!r.ok)throw new Error('gh '+r.status);return dec(JSON.parse(atob((await r.json()).content.replace(/\n/g,''))))};
 try{const r=await fetch(U+'trees/HEAD?recursive=1',{headers:hd,cache:'no-store'});if(!r.ok)return;
  const L=((await r.json()).tree||[]).filter(x=>x.type==='blob'&&x.path.startsWith('e/')).map(x=>[x.path.slice(2),x.sha]).sort((a,b)=>a[0]<b[0]?-1:1),novos=[];
  const cur=id=>novos.find(e=>e.id===id)||EV.find(e=>e.id===id);
  for(const [n,s] of L){const id=n.replace(/\.x$/,'');if(!JVI.test(id)||JVX.has(n))continue;
   try{if(n===id){if(cur(id)){JVX.add(n);continue}const j=await ler(s),l=j.id===id&&Array.isArray(j.evs)?j.evs.map(e=>jvOk(e,id)):[null];if(l.every(Boolean))novos.push(...l);else console.warn('entrada recusada',id);JVX.add(n)}
    else{const c=cur(id);if(c&&!c.x){const j=await ler(s);if(j.desfaz===id)[id,id+'-s'].forEach(i=>{const e=cur(i);if(e&&!e.x&&e.v===j.v0){const k=novos.indexOf(e),m={...e,x:1,v:e.v+1};if(k>=0)novos[k]=m;else novos.push(m)}})}if(c)JVX.add(n)}}
   catch(e){console.warn('entrada ilegível',id)}}
  if(novos.length){see(novos);EV=merge(EV,novos)}}catch(e){}}
async function load(){const R=await pull();EV=merge(D.eventos||[],local(),R);see(EV);applyStatus();badge();
 const n=EV;await inbox();if(n!==EV){applyStatus();rerender()}
 if(pullOk&&unsent())push()} /* o que ficou só no aparelho (novo ou editado) sobe sozinho */
/* a cada 2 min: busca, reenvia o que ficou pendente e redesenha se mudou (sem atrapalhar quem está digitando) */
async function tick(){const antes=JSON.stringify(EV.map(e=>[e.id,e.v])),R=await pull();if(!pullOk){badge();return}
 EV=merge(EV,R);rebase();applyStatus();await inbox();applyStatus();if(unsent())await push();badge();
 if(antes!==JSON.stringify(EV.map(e=>[e.id,e.v]))&&!document.querySelector('dialog[open]')&&!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName||''))rerender()}
async function add(e){e.id=e.id||(Date.now().toString(36)+Math.random().toString(36).slice(2,6));e.quem=e.quem||user;
 const base=e.v?SEEN.get(e.id+'|'+e.v):null,cur=EV.find(x=>x.id===e.id);e={...e,v:Math.max(Date.now(),((cur&&cur.v)||0)+1)};
 if(base){const p=PEND.get(e.id);PEND.set(e.id,{base:p?p.base:base,e})}
 see([e]);EV=merge(EV,[e]);const l=await pull();if(pullOk){EV=merge(EV,l);rebase()}
 applyStatus();await push();rerender()}
function applyStatus(){const last={};LV().filter(e=>e.t==='status').forEach(e=>last[e.casa]=e.val);xApply();casas.forEach(c=>{if(c.st0===undefined)c.st0=c.st;c.st=last[c.id]||c.st0})}
function badge(){let b=$('#sync');if(!b){b=document.createElement('span');b.id='sync';$('.who').prepend(b)}
 b.textContent=syncState==='ok'?'● sincronizado':syncState==='erro'?'● erro ao sincronizar':'● só neste aparelho';b.className='sync '+syncState;
 b.title=syncState==='local'?'Registros ficam neste aparelho até a sincronização ser ligada. Use “Anotar” para mandar ao Claude.':''}
const anotOf=id=>evOf(id).filter(e=>e.t==='anot').sort((a,b)=>(a.v||0)-(b.v||0)).pop();
const VIA=e=>e.via==='jarvis'?' <span class="tag">via Jarvis</span>':'';
const evOf=id=>LV().filter(e=>String(e.casa)===String(id)&&e.t!=='status'&&e.t!=='casa');

/* ---------- situação de contato ---------- */
function sit(c){const l=evOf(c.id);if(!l.length)return null;
 const lc=[...l].reverse().find(e=>e.t==='contato'),lr=[...l].reverse().find(e=>e.t==='resposta'),pres=l.filter(e=>e.t==='presenca').length;
 if(l.some(e=>e.t==='show'))return{k:'show',txt:'show marcado'};
 if(lr&&(!lc||lr.d>=lc.d)&&lr.prox&&lr.prox<=TODAY())return{k:'fu',txt:'follow-up '+(lr.prox===TODAY()?'hoje':'atrasado')};
 if(lr&&(!lc||lr.d>=lc.d))return{k:'resp',txt:'respondeu '+fmt(lr.d)};
 if(lc){const p=lc.prox||'';if(p&&p<=TODAY())return{k:'fu',txt:'follow-up '+(p===TODAY()?'hoje':'atrasado')};return{k:'wait',txt:'aguardando · '+days(lc.d,TODAY())+' dias'}}
 if(pres)return{k:'pres',txt:'presença: '+pres};return null}

/* ---------- mensagem pronta ---------- */
const phone=c=>{const m=(c.contato||'').match(/\(?\b(\d{2})\)?\s*(9?\d{4})[-\s]?(\d{4})\b/);return m?'55'+m[1]+m[2]+m[3]:''};
const mail=c=>{const m=[c.contato,c.site].join(' ').match(/[\w.+-]+@[\w-]+\.[\w.]+/);return m?m[0]:''};
function msg(c){const me=NOME[user]||user;const b=(c.bandas||'').split(/\s*[|,;]\s*/).map(x=>x.replace(/\s*[—-].*$/,'').trim()).filter(x=>x&&!x.startsWith('@'))[0];
 const g=c.sm?'Vi que a casa ainda não tem música ao vivo e acho que uma noite de blues combinaria muito com o espaço. Levamos nosso próprio som, só precisamos de uma tomada, e topamos fazer uma noite de teste.'
  :b?`Acompanho a programação de vocês (vi o show de ${b}) e acho que o nosso som combina com o público da casa.`
  :c.estilos?`Vi que a casa recebe ${c.estilos.split(/[,;]/)[0].trim()} e acho que o nosso som combina com o público de vocês.`:'Acho que o nosso som combina com a casa.';
 return`Olá, pessoal do ${c.nome}! Aqui é ${me}, da Lorenzo Blues Band: blues e blues-rock do Rio, em quarteto com bateria, trio ou duo.\n\n${g}\n\nGostaríamos de propor uma data em 2027. Vídeos e repertório: https://lorenzobluesband.github.io\n\nPodemos conversar? Obrigado!`}
function msgDlg(c){const fu0=evOf(c.id).some(e=>e.t==='contato'),t=msgT(c,fu0?'fu':'prop'),p=phone(c),m=mail(c);
 dlg(`Mensagem pronta · ${esc(c.nome)}`,`<label>Modelo<select id="mmod"><option value="prop">Proposta</option><option value="fu"${fu0?' selected':''}>Follow-up</option></select></label><textarea id="mtx" rows="11">${esc(t)}</textarea>
 <div class="acts">${p?`<a class="btn" id="mwa" target="_blank" rel="noopener" href="#">Abrir no WhatsApp</a>`:''}${m?`<a class="btn" id="mml" href="#">Abrir e-mail</a>`:''}<button class="btn ghost" id="mcp" type="button">Copiar (para DM)</button></div>
 <p class="hint">Depois de enviar, marque abaixo para entrar no histórico.</p>
 <div class="acts"><select id="mcn">${CANAIS.map(x=>`<option${x===(p?'WhatsApp':m?'E-mail':'Instagram DM')?' selected':''}>${x}</option>`).join('')}</select><button class="btn" id="msent" type="button">Enviei</button></div>`);
 const T=()=>$('#mtx').value;$('#mmod').onchange=e=>$('#mtx').value=msgT(c,e.target.value);
 if(p)$('#mwa').onclick=e=>{e.currentTarget.href='https://wa.me/'+p+'?text='+encodeURIComponent(T())};
 if(m)$('#mml').onclick=e=>{e.currentTarget.href='mailto:'+m+'?subject='+encodeURIComponent('Lorenzo Blues Band · proposta de show')+'&body='+encodeURIComponent(T())};
 $('#mcp').onclick=()=>navigator.clipboard.writeText(T()).then(()=>$('#mcp').textContent='Copiado');
 $('#msent').onclick=async()=>{const d=ISO(Date.now()+7*864e5);await add({t:'contato',casa:c.id,d:TODAY(),canal:$('#mcn').value,txt:T(),prox:d});closeDlg()}}

/* ---------- registro (contato, resposta, presença, show, pós-show) ---------- */
function regDlg(c,tipo,ev){dlg(`Registrar · ${esc(c.nome)}`,`<label>Tipo<select id="rt">${Object.entries(TIPOS).map(([k,v])=>`<option value="${k}"${k===tipo?' selected':''}>${v}</option>`).join('')}</select></label>
 <label>Data<input type="date" id="rd" value="${TODAY()}"></label>
 <label>Canal<select id="rc"><option></option>${CANAIS.map(x=>`<option>${x}</option>`).join('')}</select></label>
 <label>O que aconteceu<textarea id="rx" rows="4" placeholder="Ex.: pediram vídeo e repertório; chamar o Daniel na quinta"></textarea></label>
 <label>Próximo follow-up<input type="date" id="rp"></label>
 <div id="rshow" hidden><label>Data do show<input type="date" id="sd"></label><label>Cachê total (R$)<input id="sc" inputmode="numeric"></label><label>Formação<select id="sf"><option>Quarteto</option><option>Trio</option><option>Duo</option></select></label><label>Situação<select id="ss"><option>Confirmado</option><option>Negociando</option></select></label></div>
 <div id="rpos" hidden><label>Público (aprox.)<input id="pp" inputmode="numeric"></label><label>Consumo / couvert<input id="pc"></label><label>Responsável na casa (nome e contato)<input id="pr"></label><label>Vale voltar?<select id="pv"><option>Sim</option><option>Talvez</option><option>Não</option></select></label></div>
 <div class="acts"><button class="btn" id="rok" type="button">Salvar</button></div>`);
 const tg=()=>{const sh=$('#rt').value==='show';$('#rshow').hidden=!sh;$('#rpos').hidden=$('#rt').value!=='posshow';['#rd','#rc','#rp'].forEach(s=>$(s).closest('label').hidden=sh)};$('#rt').onchange=tg;tg();
 if(ev){const sv=(s,v)=>{if($(s)&&v!=null)$(s).value=v};sv('#rd',ev.d);sv('#rc',ev.canal);sv('#rx',ev.txt);sv('#rp',ev.prox);sv('#sd',ev.data);sv('#sc',ev.cache);sv('#sf',ev.form);sv('#ss',ev.sit);sv('#pp',ev.pub);sv('#pc',ev.cons);sv('#pr',ev.resp);sv('#pv',ev.volta);tg();$('#xdlg h3').textContent='Editar registro · '+c.nome}
 $('#rok').onclick=async()=>{const t=$('#rt').value,e={t,casa:c.id,d:$('#rd').value||TODAY(),canal:$('#rc').value,txt:$('#rx').value.trim(),prox:$('#rp').value};
  if(t==='show'){if(!$('#sd').value){alert('Preencha a data do show.');return}e.d=TODAY();Object.assign(e,{data:$('#sd').value,cache:$('#sc').value,form:$('#sf').value,sit:$('#ss').value})}
  if(t==='posshow')Object.assign(e,{pub:$('#pp').value,cons:$('#pc').value,resp:$('#pr').value,volta:$('#pv').value});
  if(ev){for(const k in ev)if(!(k in e))e[k]=ev[k];e.id=ev.id}await add(e);closeDlg()}}

/* ---------- anotações fixas do contato (a mais recente vale) ---------- */
function anotDlg(c){const an=anotOf(c.id);
 dlg(`Anotações · ${esc(c.nome)}`,`<label>Quem é o contato, o que a casa quer, combinados, ideias<textarea id="ax" rows="10">${esc(an?an.txt:'')}</textarea></label>
 <div class="acts"><button class="btn" id="aok" type="button">Salvar</button></div>`);
 $('#aok').onclick=async()=>{await add({t:'anot',casa:c.id,d:TODAY(),txt:$('#ax').value.trim()});closeDlg()}}

/* ---------- diálogo genérico ---------- */
function dlg(t,h){let d=$('#xdlg');if(!d){d=document.createElement('dialog');d.id='xdlg';document.body.appendChild(d)}
 d.innerHTML=`<div class="xh"><h3>${t}</h3><button class="btn ghost" type="button" id="xclose">Fechar</button></div><div class="xb">${h}</div>`;$('#xclose').onclick=closeDlg;d.showModal()}
const closeDlg=()=>{const d=$('#xdlg');if(d&&d.open)d.close()};

/* ---------- viagem ---------- */
const RIO=[-22.9035,-43.2096];
const km=(a,b)=>{const r=Math.PI/180,dl=(b[0]-a[0])*r,dn=(b[1]-a[1])*r,x=Math.sin(dl/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dn/2)**2;return 6371*2*Math.asin(Math.sqrt(x))*1.3};
const hrs=k=>{const h=k/65;return h<1?Math.round(h*60)+' min':h.toFixed(1).replace('.',',')+' h'};
function trip(c){if(!c.lat)return;const near=casas.filter(x=>x.lat&&x.id!==c.id&&km([c.lat,c.lon],[x.lat,x.lon])<=70).sort((a,b)=>km([c.lat,c.lon],[a.lat,a.lon])-km([c.lat,c.lon],[b.lat,b.lon]));
 const fs=(D.festivais||[]).filter(f=>f.lat&&km([c.lat,c.lon],[f.lat,f.lon])<=90);const dr=km(RIO,[c.lat,c.lon]);
 $('#side').innerHTML=`<h3>Viagem · ${esc(c.bairro||c.nome)}</h3><p class="meta">Do Centro do Rio: ~${Math.round(dr)} km · ~${hrs(dr)} de estrada (estimativa)</p>
 <p>${near.length} casas até ~70 km. Dá para juntar 2 ou 3 datas num fim de semana e dividir o transporte.</p>
 <ol class="trip">${[c,...near].map(x=>`<li><a href="#" data-go="${x.id}">${esc(x.nome)}</a> <span class="meta">${esc(x.bairro)} · P${esc(x.prio)}${x.b==='Sim'?' · bateria':''}${x.sm?' · sem música ainda':''}${x===c?'':' · '+Math.round(km([c.lat,c.lon],[x.lat,x.lon]))+' km'}</span></li>`).join('')}</ol>
 ${fs.length?`<h4>Festivais perto</h4><ul>${fs.map(f=>`<li>${esc(f.Nome)} <span class="meta">${esc(f['Janela 2027 (estimada?)']||f['Última edição']||'')}</span></li>`).join('')}</ul>`:''}`;
 if(map)map.fitBounds([[c.lat,c.lon],...near.map(x=>[x.lat,x.lon])],{padding:[30,30],maxZoom:13})}

/* ---------- ficha: histórico + ações ---------- */
const _ficha=ficha;
ficha=function(c){const all=evOf(c.id),an=anotOf(c.id),l=all.filter(e=>e.t!=='anot').slice().reverse(),s=sit(c);
 return _ficha(c)+`<div class="xbox"><div class="acts"><button class="btn" data-msg="${c.id}" type="button">Mensagem pronta</button><button class="btn ghost" data-reg="${c.id}" type="button">Registrar</button><button class="btn ghost" data-trip="${c.id}" type="button">Montar viagem</button><button class="btn ghost" data-anot="${c.id}" type="button">Anotações</button>${can('contatos')?`<button class="btn ghost" data-casaed="${c.id}" type="button">Editar casa</button>`:''}</div>${c.prog?`<p><b>Programação:</b> ${esc(c.prog)}</p>`:''}
 ${an?`<div class="anot"><h4>Anotações do contato</h4><div>${esc(an.txt).replace(/\n/g,'<br>')}</div><p class="meta">atualizado ${fmt(an.d)} · ${esc(NOME[an.quem]||an.quem||'')}</p></div>`:''}
 ${s?`<p class="sit ${s.k}">${esc(s.txt)}</p>`:''}<h4>Histórico</h4>${l.length?`<ol class="tl">${l.map(e=>`<li><b>${fmt(e.d)}</b> · ${esc(TIPOS[e.t]||e.t)}${e.canal?' · '+esc(e.canal):''} · ${esc(NOME[e.quem]||e.quem||'')}${VIA(e)}${e.com?' · com '+esc(e.com):''}${e.t==='nota'&&e.show?' · do show':''}${e.txt?`<div>${esc(e.txt).slice(0,1200).replace(/\n/g,'<br>')}</div>`:''}${e.t==='show'?`<div>Show ${fmt(sDt(e))} · ${esc(e.form||'')} · R$ ${esc(e.cache||'?')} · ${esc(e.sit||'')}</div>`:''}${e.t==='posshow'?`<div>Público ${esc(e.pub||'?')} · ${esc(e.cons||'')} · ${esc(e.resp||'')} · voltar: ${esc(e.volta||'')}</div>`:''}${e.prox?`<div class="meta">próximo follow-up: ${fmt(e.prox)}</div>`:''}${can('contatos')?`<div class="acts"><button class="btn ghost sm" data-hed="${e.id}" type="button">Editar</button><button class="btn ghost sm" data-xid="${e.id}" type="button">Apagar</button></div>`:''}</li>`).join('')}</ol>`:'<p class="meta">Nenhum registro ainda.</p>'}</div>`};
document.addEventListener('click',e=>{const t=e.target.closest('[data-msg],[data-reg],[data-trip],[data-go],[data-anot]');if(!t)return;
 const id=t.dataset.msg||t.dataset.reg||t.dataset.trip||t.dataset.go||t.dataset.anot,c=casas.find(x=>String(x.id)===String(id));if(!c)return;e.preventDefault();
 if(t.dataset.anot)anotDlg(c);else if(t.dataset.msg)msgDlg(c);else if(t.dataset.reg)regDlg(c);else if(t.dataset.trip)trip(c);else{show('mapa');$('#side').innerHTML=ficha(c);if(map&&c.lat)map.setView([c.lat,c.lon],14)}});
document.addEventListener('change',e=>{if(!e.target.classList.contains('st'))return;add({t:'status',casa:e.target.dataset.id,d:TODAY(),val:e.target.value})});

/* ---------- abas novas ---------- */
const nav=document.querySelector('nav');
[['hoje','Hoje'],['contatos','Contatos'],['agenda','Agenda'],['numeros','Números'],['videos','Vídeos']].forEach(([v,t],i)=>{const b=document.createElement('button');b.setAttribute('role','tab');b.dataset.v=v;b.textContent=t;i===0?nav.prepend(b):i===1?nav.children[0].after(b):nav.appendChild(b);
 const s=document.createElement('section');s.className='view';s.id='v-'+v;$('main.wrap').appendChild(s)});
const _render=render;
render=function(){_render();const v=$('.view.on').id.slice(2);if(v==='hoje')drawHoje();if(v==='contatos')drawContatos();if(v==='videos')drawVideos();if(v==='agenda')drawAgenda();if(v==='numeros')drawNum();if(v==='casas')deco()};
function rerender(){render();const h=$('#side h3');const c=h&&casas.find(x=>x.nome===h.textContent);if(c&&$('.view.on').id==='v-mapa')$('#side').innerHTML=ficha(c)}
function deco(){$$('#list article').forEach(a=>{const h=a.querySelector('h4[data-id]');if(!h||a.querySelector('.sit'))return;const c=casas.find(x=>String(x.id)===h.dataset.id),s=c&&sit(c);
 const tags=a.querySelector('.tags');if(s&&tags)tags.insertAdjacentHTML('afterbegin',`<span class="sit ${s.k}">${esc(s.txt)}</span>`);
 a.insertAdjacentHTML('beforeend',`<div class="acts"><button class="btn sm" data-msg="${c.id}" type="button">Mensagem</button><button class="btn ghost sm" data-reg="${c.id}" type="button">Registrar</button></div>`)})}
const row=(c,extra)=>`<li><a href="#" data-go="${c.id}">${esc(c.nome)}</a> <span class="meta">${esc(c.bairro)}${extra?' · '+extra:''}</span> <button class="btn ghost sm" data-msg="${c.id}" type="button">Mensagem</button> <button class="btn ghost sm" data-reg="${c.id}" type="button">Registrar</button></li>`;
function drawHoje(){const S=casas.map(c=>({c,s:sit(c)}));const g=k=>S.filter(x=>x.s&&x.s.k===k);
 const prox=LV().filter(e=>e.t==='show'&&e.sit!=='Cancelado'&&sDt(e)>=TODAY()).sort((a,b)=>sDt(a).localeCompare(sDt(b))).slice(0,5);
 const pres=g('pres').map(x=>x.c);const novos=casas.filter(c=>!sit(c)&&c.prio==='1'&&c.st==='A fazer'&&(phone(c)||mail(c))).slice(0,8);
 $('#v-hoje').innerHTML=`<div class="cols">
 <div><h3>Follow-up para hoje</h3>${g('fu').length?`<ul class="tl">${g('fu').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nada pendente.</p>'}</div>
 <div><h3>Responderam</h3>${g('resp').length?`<ul class="tl">${g('resp').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nenhuma resposta registrada.</p>'}</div>
 <div><h3>Aguardando resposta</h3>${g('wait').length?`<ul class="tl">${g('wait').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nenhum contato em aberto.</p>'}</div>
 <div><h3>Já com presença, prontas para o contato</h3>${pres.length?`<ul class="tl">${pres.map(c=>row(c,sit(c).txt)).join('')}</ul>`:'<p class="meta">Nenhuma ainda.</p>'}</div>
 <div><h3>Sugestão: próximas a contatar</h3><p class="meta">Prioridade 1, sem registro e com WhatsApp ou e-mail.</p><ul class="tl">${novos.map(c=>row(c,phone(c)?'WhatsApp':'e-mail')).join('')}</ul></div>
 <div><h3>Próximos shows</h3>${prox.length?`<ul class="tl">${prox.map(e=>{const c=casas.find(x=>String(x.id)===String(e.casa));return`<li><b>${fmt(sDt(e))}</b> · ${esc(shNome(e))} · ${esc(e.form||'')} · ${esc(e.sit||'')}</li>`}).join('')}</ul>`:'<p class="meta">Nenhum show registrado.</p>'}</div>
 ${posPend().length?`<div><h3>Pós-show pendente</h3><p class="meta">Como foi? Público, consumo, se vale voltar.</p><ul class="tl">${posPend().map(e=>`<li><b>${fmt(sDt(e))}</b> · ${esc(shNome(e))} <button class="btn ghost sm" data-pos="${e.casa}" type="button">Registrar pós-show</button></li>`).join('')}</ul></div>`:''}</div>`;
 $$('[data-pos]').forEach(b=>b.onclick=()=>regDlg(casas.find(x=>String(x.id)===String(b.dataset.pos)),'posshow'))}
/* ---------- aba Contatos: funil de casas em conversa ---------- */
let ctF='todas',ctQ='';
const ETAPA={fu:'Follow-up vencido',resp:'Respondeu',wait:'Aguardando',show:'Show marcado',pres:'Presença',nota:'Só anotação'};
function drawContatos(){const L=casas.filter(c=>evOf(c.id).length).map(c=>{const l=evOf(c.id),r=l.filter(e=>e.t!=='anot'),an=anotOf(c.id),s=sit(c)||{k:'nota',txt:'anotação'};
  const last=r[r.length-1],px=[...r].reverse().find(e=>e.prox);return{c,s,an,last,prox:px?px.prox:''}});
 const cnt=k=>L.filter(x=>x.s.k===k).length;
 let V=L.filter(x=>ctF==='todas'||x.s.k===ctF).filter(x=>!ctQ||(x.c.nome+' '+x.c.bairro+' '+(x.an?x.an.txt:'')+' '+(x.c.contato||'')).toLowerCase().includes(ctQ));
 V.sort((a,b)=>(a.prox||'9999').localeCompare(b.prox||'9999'));
 const sem=casas.filter(c=>!evOf(c.id).length).sort((a,b)=>a.nome.localeCompare(b.nome));
 $('#v-contatos').innerHTML=`${can('contatos')?'<div class="acts"><button class="btn sm" data-casaed="" type="button" id="ctnew">+ Cadastrar casa</button></div>':''}<div class="acts ctbar">${[['todas','Todas',L.length],...Object.keys(ETAPA).map(k=>[k,ETAPA[k],cnt(k)]).filter(x=>x[2])].map(([k,t,n])=>`<button type="button" class="btn sm ${ctF===k?'':'ghost'}" data-ctf="${k}">${t} (${n})</button>`).join('')}
  <input id="ctq" placeholder="Buscar casa, pessoa, anotação" value="${esc(ctQ)}"></div>
 <div class="acts"><input id="ctadd" list="ctl" placeholder="Adicionar casa ao funil (digite o nome)"><datalist id="ctl">${sem.map(c=>`<option value="${esc(c.nome)}">`).join('')}</datalist><button class="btn sm" id="ctaddb" type="button">Registrar contato</button><button class="btn ghost sm" id="ctaddn" type="button">Anotar</button></div>
 ${V.length?`<div class="scroll"><table class="stack ctt"><tr><th>Casa</th><th>Etapa</th><th>Contato</th><th>Último registro</th><th>Próximo follow-up</th><th>Anotações</th><th></th></tr>
 ${V.map(x=>`<tr><td><a href="#" data-go="${x.c.id}">${esc(x.c.nome)}</a><div class="meta">${esc(x.c.bairro||'')}${x.c.st?' · '+esc(x.c.st):''}</div></td>
 <td><span class="sit ${x.s.k}">${esc(x.s.txt)}</span></td>
 <td class="meta">${esc(x.c.contato||'').slice(0,90)}${x.c.ig?`<div>${esc(x.c.ig)}</div>`:''}</td>
 <td>${x.last?`${fmt(x.last.d)} · ${esc(TIPOS[x.last.t]||x.last.t)}${x.last.canal?' · '+esc(x.last.canal):''}<div class="meta">${esc((x.last.txt||'').slice(0,140))}${(x.last.txt||'').length>140?'…':''}</div>`:'–'}</td>
 <td>${x.prox?`<b class="${x.prox<=TODAY()?'late':''}">${fmt(x.prox)}</b>`:'–'}</td>
 <td class="meta">${x.an?esc(x.an.txt.slice(0,220))+(x.an.txt.length>220?'…':''):''}</td>
 <td><div class="acts"><button class="btn sm" data-msg="${x.c.id}" type="button">Mensagem</button><button class="btn ghost sm" data-reg="${x.c.id}" type="button">Registrar</button><button class="btn ghost sm" data-anot="${x.c.id}" type="button">Anotações</button></div></td></tr>`).join('')}</table></div>`
  :'<p class="meta">Nenhuma casa nesse filtro. Registre um contato ou anote na ficha de uma casa para ela aparecer aqui.</p>'}`;
 $$('[data-ctf]').forEach(b=>b.onclick=()=>{ctF=b.dataset.ctf;drawContatos()});
 $('#ctq').oninput=e=>{ctQ=e.target.value.toLowerCase();const p=e.target.selectionStart;drawContatos();const i=$('#ctq');i.focus();i.setSelectionRange(p,p)};
 const pick=()=>casas.find(c=>c.nome===$('#ctadd').value);
 $('#ctaddb').onclick=()=>{const c=pick();if(c)regDlg(c,'contato')};$('#ctaddn').onclick=()=>{const c=pick();if(c)anotDlg(c)}}
/* ---------- aba Vídeos: só players do YouTube (nada é hospedado no site) ----------
   Catálogo = D.videos (videos.json, vindo do Claude) + eventos t:'video' (op add/del) gravados pelo painel.
   Grupos: shows (sets/musicas), outros, avulsas e arquivo (shows antigos da LBB e da BR61, com flyer). */
let vdF='shows',vdEd=false,vdB='',VF={loc:new Set(),de:'',ate:'',mus:new Set(),open:false};
/* local normalizado: 'Duck Walk Pub, Praça da Bandeira' -> 'Duck Walk Pub' */
const locOf=c=>{c=c||'';if(/^(Outros vídeos|Gravações|Clipe)/.test(c))return'Sem local definido';if(/^Arena Carioca/.test(c))return'Arena Carioca Chacrinha';return c.split(/,| \(|:/)[0].trim()};
const vfOn=()=>VF.loc.size||VF.de||VF.ate||VF.mus.size;
const okG=s=>{const y=(s.data||'').slice(0,4);return(!VF.loc.size||VF.loc.has(locOf(s.casa)))&&(!VF.de||y>=VF.de)&&(!VF.ate||y<=VF.ate)&&[...VF.mus].every(k=>memSet(s).has(k))};
const VADM=()=>can('videos'),LBB='Lorenzo Blues Band';
/* integrantes (para acrescentar alguém, é só pôr na lista) */
const MEMB=[['lorenzo','Marcell'],['thiago','Thiago'],['levy','Levy'],['cesar','Cesar'],['rui','Rui'],['alanj','Alan James'],['felipe','Felipe'],['adriano','Adriano'],['alanf','Alan Fontenele']];
/* nomes digitados em "Outros participantes" viram integrantes disponíveis (chave x:Nome) em todos os shows */
const cleanN=n=>(n||'').replace(/\([^)]*\)/g,'').trim();
const keyN=n=>{const c=cleanN(n),b=MEMB.find(m=>m[1].toLowerCase()===c.toLowerCase());return b?b[0]:'x:'+c};
const outItems=s=>(s.mus_outros||'').split(',').map(x=>x.trim()).filter(x=>cleanN(x));
const memSet=s=>new Set([...(s.mus||[]),...outItems(s).map(keyN)]);
const memLabel=k=>k.startsWith('x:')?k.slice(2):(MEMB.find(m=>m[0]===k)||[k,k])[1];
function membros(V){const ex=new Map();[...V.shows,...V.arquivo,...V.sessoes].forEach(s=>memSet(s).forEach(k=>{if(k.startsWith('x:')&&!ex.has(k.toLowerCase()))ex.set(k.toLowerCase(),k)}));
 return[...MEMB,...[...ex.values()].sort((a,b)=>a.localeCompare(b)).map(k=>[k,k.slice(2)])]}
const formTxt=s=>{const l=(s.mus||[]).map(memLabel),low=l.map(x=>x.toLowerCase());outItems(s).forEach(x=>{if(!low.includes(cleanN(x).toLowerCase()))l.push(x)});return l.length?'Formação: '+l.join(', '):''};
const ytId=s=>{s=(s||'').trim();const m=s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed)\/)([\w-]{11})/);return m?m[1]:/^[\w-]{11}$/.test(s)?s:''};
const GRP=g=>g==='sets'||g==='musicas'||g==='arq'||g==='ses';
const POOL=(V,g)=>g==='arq'?V.arquivo:g==='ses'?V.sessoes:V.shows,VL=g=>g==='arq'||g==='ses'?'videos':g;
const vkey=(g,s)=>GRP(g)?g+'|'+s.data+'|'+s.casa:g;
const MS=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const fmtA=x=>{const [y,m,dd]=(x||'').split('-');if(!/^\d\d$/.test(m||''))return y||'';const mm=MS[+m-1]||'';return /^\d\d$/.test(dd||'')?`${dd}/${m}/${y}`:`${mm}/${y}`};
function vids(){const B=D.videos||{};const V={atualizado:B.atualizado,shows:(B.shows||[]).map(s=>({...s,sets:[...(s.sets||[])],musicas:[...(s.musicas||[])]})),outros:[...(B.outros||[])],avulsas:[...(B.avulsas||[])],arquivo:(B.arquivo||[]).map(a=>({...a,videos:[...(a.videos||[])]})),sessoes:(B.sessoes||[]).map(a=>({...a,videos:[...(a.videos||[])]}))},lixo={};
 const lists=()=>[['outros',null,V.outros],['avulsas',null,V.avulsas],...V.shows.flatMap(s=>[['sets',s,s.sets],['musicas',s,s.musicas]]),...V.arquivo.map(a=>['arq',a,a.videos]),...V.sessoes.map(a=>['ses',a,a.videos])];
 const find=id=>{for(const [g,s,l] of lists()){const i=l.findIndex(x=>x.id===id);if(i>=0)return{g,s,l,i}}return null};
 LV().filter(e=>e.t==='video'||e.t==='vgrupo').sort((a,b)=>(a.v||0)-(b.v||0)).forEach(e=>{
  if(e.t==='vgrupo'){const s=POOL(V,e.k).find(x=>x.data===e.data&&x.casa===e.sc);if(s){if(e.nd)s.data=e.nd;if(e.nc)s.casa=e.nc;if(e.nb&&e.k==='arq')s.banda=e.nb;if(e.nn!=null)s.nota=e.nn;if(e.nf)s.flyer=e.nf;if(e.nm)s.mus=e.nm;if(e.no!=null)s.mus_outros=e.no}return}
  const f=find(e.vid);
  if(e.op==='del'){if(f){lixo[e.vid]={e,item:f.l[f.i],g:f.g,data:f.s&&f.s.data,casa:f.s&&f.s.casa,banda:f.s&&f.s.banda};f.l.splice(f.i,1)}return}
  if(e.op!=='add')return;delete lixo[e.vid];const it={t:e.titulo||'Vídeo',id:e.vid,dur:e.dur||''};if(f&&f.l[f.i].c)it.c=f.l[f.i].c;let s=null,l;
  if(e.g==='arq'){s=V.arquivo.find(x=>x.data===e.data&&x.casa===e.sc);if(!s){s={banda:e.banda||LBB,data:e.data,casa:e.sc,videos:[]};V.arquivo.push(s)}l=s.videos}
  else if(e.g==='ses'){s=V.sessoes.find(x=>x.data===e.data&&x.casa===e.sc);if(!s){s={data:e.data,casa:e.sc,videos:[]};V.sessoes.push(s)}l=s.videos}
  else if(e.g==='sets'||e.g==='musicas'){s=V.shows.find(x=>x.data===e.data&&x.casa===e.sc);if(!s){s={data:e.data,casa:e.sc,sets:[],musicas:[]};V.shows.push(s)}l=s[e.g]}else l=V[e.g==='avulsas'?'avulsas':'outros'];
  if(f&&vkey(f.g,f.s)===vkey(e.g,s||{})){f.l[f.i]=it;return}
  if(f)f.l.splice(f.i,1);GRP(e.g)?l.push(it):l.unshift(it)});
 const byD=(a,b)=>(b.data||'').localeCompare(a.data||'');
 V.shows=V.shows.filter(s=>s.sets.length||s.musicas.length).sort(byD);V.arquivo=V.arquivo.filter(a=>a.videos.length).sort(byD);V.sessoes=V.sessoes.filter(a=>a.videos.length).sort(byD);
 V.lixo=Object.values(lixo).sort((a,b)=>(b.e.v||0)-(a.e.v||0));V.where={};lists().forEach(([g,s,l])=>l.forEach(x=>V.where[x.id]={g,data:s&&s.data,casa:s&&s.casa,banda:s&&s.banda}));return V}
const vcard=v=>`<div class="vid"><button type="button" class="vthumb" data-yt="${esc(v.id)}" aria-label="Tocar ${esc(v.t)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy"><span class="play">▶</span>${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}</button><div class="vt">${esc(v.t)} ${vmTag(v.id)} <a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener" class="meta">YouTube ↗</a>${v.c?`<div class="meta">canal: ${esc(v.c)}</div>`:''}</div>${vdEd&&VADM()?`<div class="acts vadm"><button type="button" class="btn ghost sm" data-vmk="${esc(v.id)}">Reels</button><button type="button" class="btn ghost sm" data-ved="${esc(v.id)}">Editar</button><button type="button" class="btn ghost sm" data-vdel="${esc(v.id)}">Excluir</button></div>`:''}</div>`;
const fly=s=>s.flyer&&s.flyer.startsWith('gh:')?`<button type="button" class="vfly" data-fly="" data-flt="${esc(fmtA(s.data)+' · '+s.casa)}" aria-label="Ver flyer"><img data-ghf="${esc(s.flyer.slice(3))}" alt="Flyer"></button>`:s.flyer?`<button type="button" class="vfly" data-fly="${esc(s.flyer)}" data-flt="${esc(fmtA(s.data)+' · '+s.casa)}" aria-label="Ver flyer"><img src="${esc(s.flyer)}" alt="Flyer" loading="lazy"></button>`:'';
const GN={sets:'Show completo (set inteiro)',musicas:'Música de um show',ses:'Outras sessões (jam, ensaio, canja)',avulsas:'Música sem show identificado',arq:'Arquivo (shows antigos, LBB ou BR61)'};
function vidDlg(id){const V=vids(),w=id&&V.where[id];
 const pool=g=>POOL(V,g),cur=w?(GRP(w.g)?pool(w.g).find(s=>s.data===w.data&&s.casa===w.casa)[VL(w.g)]:V[w.g]).find(x=>x.id===id):null;
 const g0=w?w.g:vdF==='arq'?'arq':vdF==='outros'?'ses':vdF==='musicas'?'musicas':'sets';
 dlg(id?'Editar vídeo':'Cadastrar vídeo',`<label>Link do YouTube<input id="vu" value="${id?'https://youtu.be/'+esc(id):''}" placeholder="https://youtu.be/…"${id?' disabled':''}></label>
 <label>Título<input id="vtt" value="${esc(cur?cur.t:'')}" placeholder="ex.: Set 1, ou nome da música"></label>
 <label>Duração (opcional)<input id="vdu" value="${esc(cur?cur.dur:'')}" placeholder="ex.: 4:35 ou 1:02:10"></label>
 <label>Onde entra<select id="vg">${Object.entries(GN).map(([k,t])=>`<option value="${k}"${g0===k?' selected':''}>${t}</option>`).join('')}</select></label>
 <div id="vshw"><label>Show<select id="vsh"></select></label>
 <div id="vnew" class="acts"><label>Data<input type="date" id="vnd"></label><label>Casa / evento<input id="vnc" placeholder="ex.: Bistrô do Mato"></label><label id="vbl">Banda<select id="vnb"><option>${LBB}</option><option>BR61</option></select></label></div></div>
 <p class="meta" id="vmsg"></p><div class="acts"><button class="btn" id="vok" type="button">Salvar</button></div>`);
 const fill=()=>{const g=$('#vg').value,P=pool(g);$('#vsh').innerHTML=P.map(s=>`<option value="${esc(s.data+'|'+s.casa)}"${w&&w.g===g&&w.data===s.data&&w.casa===s.casa?' selected':''}>${fmtA(s.data)} · ${esc(s.casa)}${s.banda&&s.banda!==LBB?' ('+esc(s.banda)+')':''}</option>`).join('')+`<option value="+">${g==='ses'?'Nova sessão…':'Novo show…'}</option>`};
 const upd=()=>{const g=$('#vg').value,sh=GRP(g);$('#vshw').style.display=sh?'':'none';$('#vnew').style.display=sh&&$('#vsh').value==='+'?'':'none';$('#vbl').style.display=g==='arq'?'':'none'};
 $('#vg').onchange=()=>{fill();upd()};$('#vsh').onchange=upd;fill();upd();
 $('#vu').onchange=async()=>{const y=ytId($('#vu').value);$('#vmsg').textContent=y?(V.where[y]?'Esse vídeo já está no catálogo: salvar vai movê-lo/atualizá-lo.':''):'Link não reconhecido.';
  if(y&&!$('#vtt').value)try{const r=await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+y));if(r.ok){const j=await r.json();if(!$('#vtt').value)$('#vtt').value=j.title||''}}catch(e){}};
 $('#vok').onclick=async()=>{const y=id||ytId($('#vu').value);if(!y){$('#vmsg').textContent='Cole um link do YouTube válido.';return}
  const g=$('#vg').value,e={t:'video',op:'add',casa:'-',d:TODAY(),vid:y,titulo:$('#vtt').value.trim()||'Vídeo',dur:$('#vdu').value.trim(),g};
  if(GRP(g)){if($('#vsh').value==='+'){e.data=$('#vnd').value;e.sc=$('#vnc').value.trim();if(g==='arq')e.banda=$('#vnb').value;if(!e.data||!e.sc){$('#vmsg').textContent='Preencha data e casa do show novo.';return}}else[e.data,e.sc]=$('#vsh').value.split('|')}
  closeDlg();await add(e);vdF=g==='avulsas'?'musicas':g==='sets'?'shows':g==='ses'?'outros':g;drawVideos()}}
function grpDlg(k,data,casa){const V=vids(),s=POOL(V,k).find(x=>x.data===data&&x.casa===casa);if(!s)return;
 dlg(k==='ses'?'Editar sessão':'Editar show',`<label>Data<input id="gd" value="${esc(s.data)}" placeholder="AAAA-MM-DD"></label><p class="meta">Formato AAAA-MM-DD. Sem o dia exato, use xx (ex.: 2019-05-xx); só o ano: 2019-zz.</p>
 <label>Casa / evento / nome da sessão<input id="gc" value="${esc(s.casa)}"></label>
 ${k==='arq'?`<label>Banda<select id="gb">${[LBB,'BR61'].map(b=>`<option${(s.banda||LBB)===b?' selected':''}>${b}</option>`).join('')}</select></label>`:''}
 <fieldset class="gmus"><legend>Quem tocou</legend>${membros(V).map(([k,n])=>`<label><input type="checkbox" value="${esc(k)}"${memSet(s).has(k)?' checked':''}> ${esc(n)}</label>`).join('')}</fieldset>
 <label>Outros participantes (separe por vírgula)<input id="go" value="${esc(s.mus_outros||'')}" placeholder="ex.: Wlad Pinto (baixo), Maurício Sahady (canja)"></label><p class="meta">Quem você escrever aqui passa a aparecer como opção nos outros shows e no filtro.</p>
 <label>Flyer (imagem)${s.flyer?' <span class="meta">já tem; escolher outro substitui</span>':''}<input type="file" id="gfl" accept="image/*"></label>
 <label>Nota (participações, observações)<textarea id="gn" rows="3">${esc(s.nota||'')}</textarea></label>
 <p class="meta" id="gmsg"></p><div class="acts"><button class="btn" id="gok" type="button">Salvar</button></div>`);
 $('#gok').onclick=async()=>{const nd=$('#gd').value.trim(),nc=$('#gc').value.trim();if(!/^\d{4}-(\d\d|xx|yy|zz)(-(\d\d|xx))?$/.test(nd)||!nc){$('#gmsg').textContent='Confira a data (AAAA-MM-DD) e o nome.';return}
  const e={t:'vgrupo',k,casa:'-',d:TODAY(),data:s.data,sc:s.casa,nd,nc,nn:$('#gn').value.trim(),nm:[...document.querySelectorAll('.gmus input:checked')].map(i=>i.value),no:''};
  {const chk=new Set(e.nm),unchk=new Set([...document.querySelectorAll('.gmus input:not(:checked)')].map(i=>i.value));e.no=$('#go').value.split(',').map(x=>x.trim()).filter(x=>cleanN(x)&&!unchk.has(keyN(x))).join(', ')}if(k==='arq')e.nb=$('#gb').value;const fl=$('#gfl').files[0];if(fl){$('#gok').textContent='Enviando flyer…';try{e.nf=await flyUp(fl)}catch(x){$('#gmsg').textContent='Não consegui enviar o flyer (sem sincronização?).';$('#gok').textContent='Salvar';return}}closeDlg();await add(e);drawVideos()}}
function vfBar(V){const G=[...V.shows,...V.arquivo,...V.sessoes],cnt={};G.forEach(s=>{const l=locOf(s.casa);cnt[l]=(cnt[l]||0)+1});
 const locs=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]||a.localeCompare(b)),ys=[...new Set(G.map(s=>(s.data||'').slice(0,4)).filter(Boolean))].sort();
 const n=G.filter(okG).length,on=vfOn(),opt=(sel)=>'<option value="">—</option>'+ys.map(y=>`<option${sel===y?' selected':''}>${y}</option>`).join('');
 return`<details class="vfil" id="vfil"${VF.open||on?' open':''}><summary>Filtros${on?` · ${n} de ${G.length} shows e sessões`:''}</summary>
 <div class="vfr"><b>Período</b> de <select id="vfde">${opt(VF.de)}</select> até <select id="vfate">${opt(VF.ate)}</select></div>
 <div class="vfr"><b>Integrantes</b> <span class="meta">(shows em que todos os marcados tocaram; só conta show com formação preenchida)</span><div class="vfc">${membros(V).map(([k,t])=>`<label><input type="checkbox" data-vfm value="${esc(k)}"${VF.mus.has(k)?' checked':''}> ${esc(t)}</label>`).join('')}</div></div>
 <div class="vfr"><b>Local</b><div class="vfc">${locs.map(l=>`<label><input type="checkbox" data-vfl value="${esc(l)}"${VF.loc.has(l)?' checked':''}> ${esc(l)} <small class="meta">(${cnt[l]})</small></label>`).join('')}</div></div>
 ${on?'<button type="button" class="btn ghost sm" id="vfclr">Limpar filtros</button>':''}</details>`}
function drawVideos(){setTimeout(()=>flyLoad().catch(()=>{}),0);const V=vids(),sh=V.shows;if(!VADM()&&!can('formacao'))vdEd=false;
 const ged=(s,k)=>vdEd&&s?`<button type="button" class="btn ghost sm" data-vge="${k}" data-gd="${esc(s.data)}" data-gc="${esc(s.casa)}">${k==='ses'?'Editar sessão':'Editar show'}</button>`:'';
 const fm=s=>s&&formTxt(s)?`<p class="meta">${esc(formTxt(s))}</p>`:'';
 const grp=(h,l,s,k)=>l.length?`<div class="vgrp">${s&&s.flyer?`<div class="vgh">${fly(s)}<div><h3>${h}</h3>${fm(s)}${s.nota?`<p class="meta">${esc(s.nota)}</p>`:''}${ged(s,k)}</div></div>`:`<h3>${h}</h3>${fm(s)}${s&&s.nota?`<p class="meta">${esc(s.nota)}</p>`:''}${ged(s,k)}`}<div class="vgrid">${l.map(vcard).join('')}</div></div>`:'';
 const nS=sh.reduce((a,s)=>a+s.sets.length,0),nM=sh.reduce((a,s)=>a+s.musicas.length,0)+V.avulsas.length,nA=V.arquivo.reduce((a,s)=>a+s.videos.length,0);
 let body='';
 if(vdF==='shows')body=sh.filter(s=>s.sets.length&&okG(s)).map(s=>grp(`${fmt(s.data)} · ${esc(s.casa)}`,s.sets,s,'show')).join('');
 if(vdF==='musicas')body=sh.filter(s=>s.musicas.length&&okG(s)).map(s=>grp(`${fmt(s.data)} · ${esc(s.casa)}`,s.musicas,s,'show')).join('')+(vfOn()?'':grp('Outras músicas (show não identificado)',V.avulsas));
 if(vdF==='outros')body=V.sessoes.filter(okG).map(a=>grp(`${esc(fmtA(a.data))} · ${esc(a.casa)}`,a.videos,a,'ses')).join('')+(vfOn()?'':grp('Sessões sem data',V.outros));
 if(vdF==='arq'){const bs=[...new Set(V.arquivo.map(a=>a.banda||LBB))];const A=V.arquivo.filter(a=>(!vdB||(a.banda||LBB)===vdB)&&okG(a));let yr='';
  body=`<p class="meta">Shows antigos da Lorenzo Blues Band e da BR61 (nome da banda antes), reunidos de vários canais do YouTube. Toque no flyer para ver grande.</p><div class="acts">${['',...bs].map(b=>`<button type="button" class="btn sm ${vdB===b?'':'ghost'}" data-vdb="${esc(b)}">${b?esc(b):'Todas'} (${V.arquivo.filter(a=>!b||(a.banda||LBB)===b).reduce((n,a)=>n+a.videos.length,0)})</button>`).join('')}</div>`+
  A.map(a=>{const y=(a.data||'').slice(0,4),hy=y!==yr?`<h2 class="vyear">${y}</h2>`:'';yr=y;return hy+grp(`${esc(fmtA(a.data))} · ${esc(a.casa)} <span class="tag">${esc(a.banda||LBB)}</span>`,a.videos,a,'arq')}).join('')}
 if(vdF==='lixo')body=V.lixo.length?`<div class="scroll"><table class="stack"><tr><th>Vídeo</th><th>Estava em</th><th>Excluído</th><th></th></tr>${V.lixo.map(x=>`<tr><td>${esc(x.item.t)} <a class="meta" href="https://youtu.be/${esc(x.item.id)}" target="_blank" rel="noopener">YouTube ↗</a></td><td>${esc(GN[x.g])}${x.data?` · ${fmtA(x.data)} ${esc(x.casa)}`:''}</td><td>${fmt(x.e.d)} · ${esc(NOME[x.e.quem]||x.e.quem||'')}</td><td><button type="button" class="btn ghost sm" data-vres="${esc(x.item.id)}">Restaurar</button></td></tr>`).join('')}</table></div>`:'<p class="meta">Nenhum vídeo excluído.</p>';
 const mine=LV().filter(e=>e.t==='video'||e.t==='vgrupo').length;
 const adm=VADM()||can('formacao')?`<div class="acts">${VADM()?'<button type="button" class="btn sm" id="vadd">+ Cadastrar vídeo</button>':''}<button type="button" class="btn sm ${vdEd?'':'ghost'}" id="vedt">${vdEd?'Concluir edição':'Editar / excluir'}</button>${V.lixo.length?`<button type="button" class="btn sm ${vdF==='lixo'?'':'ghost'}" data-vdf="lixo">Excluídos (${V.lixo.length})</button>`:''}${mine&&syncState!=='ok'?`<button type="button" class="btn ghost sm" id="vexp">Copiar alterações para o Claude</button>`:''}</div>
 ${mine&&syncState!=='ok'?'<p class="meta">Suas alterações estão salvas só neste aparelho até a sincronização do painel voltar. Para valerem para todos, use “Copiar alterações para o Claude” e cole no chat.</p>':''}`:'';
 $('#v-videos').innerHTML=`<div class="acts">${[['shows','Shows completos',nS],['musicas','Músicas por show',nM],['outros','Outras sessões',V.outros.length+V.sessoes.reduce((a,s)=>a+s.videos.length,0)],['arq','Arquivo',nA]].map(([k,t,n])=>`<button type="button" class="btn sm ${vdF===k?'':'ghost'}" data-vdf="${k}">${t} (${n})</button>`).join('')}</div>${vdF==='lixo'?'':vfBar(V)}${adm}
 ${vdF==='arq'?'':`<p class="meta">Vídeos do canal no YouTube (não listados), do mais recente para o mais antigo. Toque na capa para assistir aqui. Atualizado em ${fmt(V.atualizado||'')}.</p>`}${body||'<p class="meta">Nenhum vídeo.</p>'}`;
 $$('[data-vdf]').forEach(b=>b.onclick=()=>{vdF=b.dataset.vdf;drawVideos()});
 const vf=$('#vfil');if(vf){vf.ontoggle=()=>{VF.open=vf.open};vf.querySelectorAll('input[data-vfl]').forEach(i=>i.onchange=()=>{VF.loc[i.checked?'add':'delete'](i.value);drawVideos()});vf.querySelectorAll('input[data-vfm]').forEach(i=>i.onchange=()=>{VF.mus[i.checked?'add':'delete'](i.value);drawVideos()});
  $('#vfde').onchange=e=>{VF.de=e.target.value;drawVideos()};$('#vfate').onchange=e=>{VF.ate=e.target.value;drawVideos()};const vc=$('#vfclr');if(vc)vc.onclick=()=>{VF.loc.clear();VF.mus.clear();VF.de=VF.ate='';drawVideos()}}
 $$('[data-vdb]').forEach(b=>b.onclick=()=>{vdB=b.dataset.vdb;drawVideos()});
 $$('#v-videos [data-fly]').forEach(b=>b.onclick=()=>dlg('Flyer · '+esc(b.dataset.flt),`<img src="${esc(b.dataset.fly)}" alt="Flyer" class="vflybig">`));
 $$('#v-videos .vthumb').forEach(b=>b.onclick=()=>{const f=document.createElement('iframe');f.src=`https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0`;f.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';f.allowFullscreen=true;f.className='vframe';f.title='Vídeo';b.replaceWith(f)});
 if(!VADM())return;
 $('#vadd').onclick=()=>vidDlg();$('#vedt').onclick=()=>{vdEd=!vdEd;if(vdF==='lixo')vdF='shows';drawVideos()};
 $$('[data-ved]').forEach(b=>b.onclick=()=>vidDlg(b.dataset.ved));
 $$('[data-vge]').forEach(b=>b.onclick=()=>grpDlg(b.dataset.vge,b.dataset.gd,b.dataset.gc));
 $$('[data-vdel]').forEach(b=>b.onclick=async()=>{if(b.dataset.ok!=='1'){b.dataset.ok='1';b.textContent='Confirmar exclusão';b.classList.remove('ghost');return}
  await add({t:'video',op:'del',casa:'-',d:TODAY(),vid:b.dataset.vdel});drawVideos()});
 $$('[data-vres]').forEach(b=>b.onclick=async()=>{const x=V.lixo.find(z=>z.item.id===b.dataset.vres);await add({t:'video',op:'add',casa:'-',d:TODAY(),vid:x.item.id,titulo:x.item.t,dur:x.item.dur||'',g:x.g,data:x.data,sc:x.casa,banda:x.banda});if(V.lixo.length<=1)vdF='shows';drawVideos()});
 const ex=$('#vexp');if(ex)ex.onclick=()=>{const t='Alterações de vídeos do painel (aplicar no videos.json):\n'+JSON.stringify(LV().filter(e=>e.t==='video'||e.t==='vgrupo').map(({id,quem,v,...r})=>({...r,quem})));navigator.clipboard.writeText(t).then(()=>ex.textContent='Copiado: cole no chat com o Claude',()=>{ex.textContent='Não consegui copiar'})}}
const MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'],MESF=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function mesOf(t){t=(t||'').toLowerCase();for(let i=0;i<12;i++)if(new RegExp('\\b('+MESF[i]+'|'+MES[i]+')\\b').test(t))return i;const m=t.match(/\b\d{1,2}\/(\d{1,2})\b/);return m&&+m[1]>=1&&+m[1]<=12?+m[1]-1:-1}
function drawAgenda(){const shows=LV().filter(e=>e.t==='show').sort((a,b)=>sDt(a).localeCompare(sDt(b)));const ind=LV().filter(e=>e.t==='indisp'&&(e.ate||e.data)>=TODAY()).sort((a,b)=>a.data.localeCompare(b.data));
 const pr=Array.from({length:12},()=>[]);(D.festivais||[]).forEach(f=>{const m=mesOf(f['Janela 2027 (estimada?)'])>=0?mesOf(f['Janela 2027 (estimada?)']):mesOf(f['Última edição']);if(m>=0)pr[m].push(['Festival',f.Nome,f['Cidade/UF'],f.Prioridade])});
 (D.editais||[]).forEach(x=>{const v=Object.values(x).join(' ');const m=mesOf(v);if(m>=0)pr[m].push(['Edital',x[Object.keys(x)[0]],'',''])});
 const li=showLi,prox=shows.filter(e=>sDt(e)>=TODAY()),pass=shows.filter(e=>sDt(e)<TODAY()).reverse();
 $('#v-agenda').innerHTML=`<div class="cols"><div><h3>Próximos shows</h3>${can('agenda')?'<div class="acts"><button class="btn sm" id="mshow" type="button">+ Marcar show</button></div>':''}${prox.length?`<ul class="tl">${prox.map(li).join('')}</ul>`:'<p class="meta">Nenhum show marcado.</p>'}${pass.length?`<details><summary class="meta">Já realizados (${pass.length})</summary><ul class="tl">${pass.map(li).join('')}</ul></details>`:''}</div>
 <div><h3>Quem não pode</h3>${can('agenda')?`<div class="acts"><label>De<input type="date" id="idt"></label><label>Até (opcional)<input type="date" id="idt2"></label><select id="iq">${Object.keys(NOME).map(u=>`<option value="${u}"${u===user?' selected':''}>${NOME[u]}</option>`).join('')}</select><input id="inote" placeholder="motivo (opcional)"><button class="btn" id="iok" type="button">Adicionar</button></div>`:''}
 ${ind.length?`<ul class="tl">${ind.map(e=>`<li><b>${fmt(e.data)}${e.ate&&e.ate!==e.data?' até '+fmt(e.ate):''}</b> · ${esc(NOME[e.quem]||e.quem)}${VIA(e)}${e.txt?' · '+esc(e.txt):''}${shows.some(s=>s.sit!=='Cancelado'&&sDt(s)>=e.data&&sDt(s)<=(e.ate||e.data))?' <span class="sit fu">conflita com show</span>':''}${ADM()||e.quem===user?` <button class="btn ghost sm" data-xid="${e.id}" type="button">Apagar</button>`:''}</li>`).join('')}</ul>`:'<p class="meta">Ninguém marcou indisponibilidade.</p>'}</div>
 <div class="wide"><h3>Prazos e janelas de 2027</h3><p class="meta">Mês estimado pela janela 2027 ou pela última edição. Confirme sempre na fonte.</p>
 <div class="months">${pr.map((l,i)=>l.length?`<div><h4>${MESF[i]}</h4><ul>${l.map(x=>`<li><span class="tag">${x[0]}</span> ${esc(x[1]||'')}${x[2]?` <span class="meta">${esc(x[2])}</span>`:''}</li>`).join('')}</ul></div>`:'').join('')}</div></div></div>`;
 if($('#mshow'))$('#mshow').onclick=()=>showDlg();
 if($('#iok'))$('#iok').onclick=()=>{if(!$('#idt').value)return;const a=$('#idt2').value;add({t:'indisp',casa:'-',d:TODAY(),data:$('#idt').value,ate:a&&a>$('#idt').value?a:'',quem:$('#iq').value,txt:$('#inote').value})}}
function drawNum(){const reg=c=>c.r;const C=casas.filter(c=>evOf(c.id).some(e=>e.t==='contato')),R=casas.filter(c=>evOf(c.id).some(e=>e.t==='resposta')),SH=LV().filter(e=>e.t==='show');
 const cash=SH.map(e=>+String(e.cache||'').replace(/\D/g,'')).filter(Boolean);const by={};
 casas.forEach(c=>{const k=reg(c);by[k]=by[k]||[0,0,0,0];by[k][0]++;if(C.includes(c))by[k][1]++;if(R.includes(c))by[k][2]++;if(evOf(c.id).some(e=>e.t==='show'))by[k][3]++});
 const ch={};LV().filter(e=>e.t==='contato').forEach(e=>{ch[e.canal||'?']=ch[e.canal||'?']||[0,0];ch[e.canal||'?'][0]++;if(EV.some(r=>r.t==='resposta'&&String(r.casa)===String(e.casa)&&r.d>=e.d))ch[e.canal||'?'][1]++});
 const pc=(a,b)=>b?Math.round(a/b*100)+'%':'–';
 $('#v-numeros').innerHTML=`<div class="kpis">${[[C.length,'casas contatadas'],[R.length,'responderam ('+pc(R.length,C.length)+')'],[SH.length,'shows marcados'],[cash.length?'R$ '+Math.round(cash.reduce((a,b)=>a+b,0)/cash.length):'–','cachê médio'],[LV().filter(e=>e.t==='presenca').length,'ações de presença']].map(([n,l])=>`<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>
 <h3>Por região</h3><div class="scroll"><table class="stack"><tr><th>Região</th><th>Casas</th><th>Contatadas</th><th>Responderam</th><th>Shows</th></tr>${Object.entries(by).sort((a,b)=>b[1][0]-a[1][0]).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v[0]}</td><td>${v[1]}</td><td>${v[2]} (${pc(v[2],v[1])})</td><td>${v[3]}</td></tr>`).join('')}</table></div>
 <h3>Por canal</h3>${Object.keys(ch).length?`<div class="scroll"><table class="stack"><tr><th>Canal</th><th>Contatos</th><th>Com resposta</th></tr>${Object.entries(ch).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${v[0]}</td><td>${v[1]} (${pc(v[1],v[0])})</td></tr>`).join('')}</table></div>`:'<p class="meta">Ainda sem contatos registrados.</p>'}`}

/* ---------- material da banda ---------- */
function material(){if($('#mat'))return;const d=document.createElement('div');d.id='mat';d.className='mat';
 d.innerHTML='<span>Material:</span><a href="https://lorenzobluesband.github.io" target="_blank" rel="noopener">Site</a><a href="https://lorenzobluesband.github.io/#videos" target="_blank" rel="noopener">Vídeos</a><a href="https://www.instagram.com/blueslorenzo/" target="_blank" rel="noopener">Instagram</a><button type="button" class="lnk" id="cpsite">Copiar link do site</button>';
 nav.insertAdjacentElement('beforebegin',d);$('#cpsite').onclick=()=>navigator.clipboard.writeText('https://lorenzobluesband.github.io').then(()=>$('#cpsite').textContent='Copiado')}

/* ---------- liga tudo após o login ---------- */
/* ---------- filtros lembrados neste aparelho ---------- */
function saveF(){try{const o={};for(const g in st){o[g]={};for(const k in st[g]){const v=st[g][k];o[g][k]=v instanceof Set?{set:[...v]}:v}}localStorage.setItem('lbb-filtros',JSON.stringify(o))}catch(e){}}
function loadF(){try{const o=JSON.parse(localStorage.getItem('lbb-filtros')||'null');if(!o)return;for(const g in o){if(!st[g])continue;for(const k in o[g]){const v=o[g][k];st[g][k]=v&&v.set?new Set(v.set):v}}}catch(e){}}
function limparF(){for(const g in st)st[g]={};saveF();['casas','fest','edit','como'].forEach(syncFilters);render()}
document.addEventListener('input',e=>{if(e.target.closest('.filters'))setTimeout(saveF,0)});
document.addEventListener('click',e=>{if(e.target.closest('.ms .clr'))setTimeout(saveF,0)});
function botaoLimpar(){$$('.filters').forEach(f=>{if(f.querySelector('.clrall'))return;const b=document.createElement('button');b.type='button';b.className='btn ghost sm clrall';b.textContent='Limpar filtros';b.onclick=limparF;f.appendChild(b)})}

/* ================= Leva 2 (21/12/2026): agenda completa, histórico editável, casas, busca, modelos,
   repertório, flyer e reels nos vídeos, financeiro privado, configurações (logins, permissões, lixeira) ================= */
const LIVE=e=>!e.x;
const CF=()=>{const o={};EV.filter(e=>e.t==='cfg'&&e.quem==='lorenzo').sort((a,b)=>(a.v||0)-(b.v||0)).forEach(e=>o[e.k]=e.val);return o};
const setCF=(k,val)=>add({id:'cfg-'+k,t:'cfg',k,val,casa:'-',d:TODAY()});
const PD={ocultas:[],videos:false,formacao:true,cache:true,agenda:true,contatos:true,repert:true};
const PL={videos:'Cadastrar, editar e excluir vídeos',formacao:'Editar dados dos shows do catálogo (formação, nota, flyer)',cache:'Ver cachês',agenda:'Marcar e editar shows e indisponibilidades',contatos:'Registrar contatos e editar casas',repert:'Editar repertório e setlists'};
const perm=u=>Object.assign({},PD,CF()['perm:'+u]||{});
const can=p=>user==='lorenzo'||!!perm(user)[p];
const ADM=()=>user==='lorenzo';
const nid=p=>p+'-'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const evById=id=>EV.find(e=>e.id===id);
const casaOf=e=>casas.find(x=>String(x.id)===String(e.casa));
const shNome=e=>{const c=casaOf(e);return c?c.nome:(e.local||'')};
const SITS=['Negociando','Confirmado','Realizado','Cancelado'];
const TABS=[['hoje','Hoje'],['contatos','Contatos'],['mapa','Mapa'],['casas','Casas'],['festivais','Festivais e eventos'],['editais','Editais'],['como','Como prospectar'],['agenda','Agenda'],['numeros','Números'],['videos','Vídeos'],['repertorio','Repertório']];
const brl=n=>'R$ '+(Math.round((+n||0)*100)/100).toLocaleString('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:2});
const num=s=>{s=String(s||'').replace(/[^\d,.-]/g,'');if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');return parseFloat(s)||0};

/* ---- aplicado a cada atualização dos registros ---- */
function xApply(){const C=CF();
 Object.keys(C).forEach(k=>{if(k.startsWith('login:')){const u=k.slice(6);if(!NOME[u])NOME[u]=C[k].nome||u}});
 EV.filter(e=>e.t==='casa'&&LIVE(e)).sort((a,b)=>(a.v||0)-(b.v||0)).forEach(e=>{let c=casas.find(x=>String(x.id)===String(e.casa));
  if(!c){c={id:String(e.casa),nome:'',bairro:'',cidade:'',regiao:'',tipo:'',ig:'',contato:'',site:'',end:'',estilos:'',como:'',pag:'',obs:'',prio:'3',st:'A fazer',status:'A fazer',musica:'',bandas:'',novo:1};casas.push(c)}
  Object.assign(c,e.f||{})});
 if(document.querySelector('nav'))applyTabs();
 document.body.classList.toggle('nocont',!can('contatos'));
 if(!ADM()&&user&&C['user:'+user]&&C['user:'+user].ativo===false){sessionStorage.removeItem('lbb-k');localStorage.removeItem('lbb-k');alert('Este login foi desativado.');location.reload()}}
function applyTabs(){const P=perm(user);$$('nav button').forEach(b=>{const v=b.dataset.v;b.hidden=(v==='financeiro'||v==='config')?!ADM():(!ADM()&&P.ocultas.includes(v))})}

/* ---- GitHub (repositório privado de dados) ---- */
const ghU=p=>`https://api.github.com/repos/${D.sync.repo}/contents/${p}`;
const ghH=()=>({Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'});
async function ghGet(p){const r=await fetch(ghU(p),{headers:ghH(),cache:'no-store'});if(r.status===404)return null;if(!r.ok)throw new Error('gh '+r.status);const j=await r.json();
 return{sha:j.sha,txt:decodeURIComponent(escape(atob(j.content.replace(/\n/g,''))))}}
async function ghPut(p,txt,sha,msg){const r=await fetch(ghU(p),{method:'PUT',headers:ghH(),body:JSON.stringify({message:msg||('painel: '+user),content:btoa(unescape(encodeURIComponent(txt))),sha:sha||undefined})});
 if(!r.ok)throw new Error('gh '+r.status);return(await r.json()).content.sha}

/* ================= AGENDA ================= */
function showDlg(ev){const c0=ev&&casaOf(ev),cc=can('cache');
 dlg(ev?'Editar show':'Marcar show',`<label>Casa ou local<input id="mcasa" list="mcl" value="${esc(ev?(c0?c0.nome:ev.local||''):'')}" placeholder="casa da lista ou qualquer local (festival, evento particular…)"><datalist id="mcl">${casas.map(c=>`<option value="${esc(c.nome)}">`).join('')}</datalist></label>
 <div class="acts"><label>Data do show<input type="date" id="msd" value="${esc(ev?sDt(ev):'')}"></label><label>Horário<input type="time" id="mhr" value="${esc(ev&&ev.hora||'')}"></label></div>
 ${cc?`<label>Cachê total (R$)<input id="msc" inputmode="numeric" value="${esc(ev&&ev.cache||'')}"></label>`:''}
 <div class="acts"><label>Formação<select id="msf">${['Quarteto','Trio','Duo'].map(x=>`<option${ev&&ev.form===x?' selected':''}>${x}</option>`).join('')}</select></label>
 <label>Situação<select id="mss">${SITS.map(x=>`<option${(ev?ev.sit:'Confirmado')===x?' selected':''}>${x}</option>`).join('')}</select></label></div>
 <label>Observação<input id="mtx" value="${esc(ev&&ev.txt||'')}" placeholder="ex.: 2 sets, começa 21h"></label><p class="meta" id="mmsg"></p>
 <div class="acts"><button class="btn" id="mok" type="button">Salvar</button>${ev?`<button class="btn ghost" id="mdel" type="button">Apagar show</button>`:''}</div>`);
 $('#mok').onclick=async()=>{const nm=$('#mcasa').value.trim(),c=casas.find(x=>x.nome===nm);if(!nm){$('#mmsg').textContent='Escreva a casa ou o local.';return}
  if(!$('#msd').value){$('#mmsg').textContent='Preencha a data do show.';return}
  const e=Object.assign({},ev||{},{t:'show',casa:c?c.id:'-',local:c?'':nm,d:ev?ev.d:TODAY(),data:$('#msd').value,hora:$('#mhr').value,form:$('#msf').value,sit:$('#mss').value,txt:$('#mtx').value.trim()});
  if(cc)e.cache=$('#msc').value;if(!ev){e.canal='';e.prox=''}await add(e);closeDlg();rerender()};
 if(ev)$('#mdel').onclick=async e=>{if(e.target.dataset.ok){await add({...ev,x:1});closeDlg();rerender()}else{e.target.dataset.ok=1;e.target.textContent='Confirmar: apagar'}}}
const CKI=['Horário e duração combinados com a casa','Som / backline combinado','Setlist pronto','Transporte combinado','Divulgação postada','Cachê e forma de pagamento combinados'];
function ckDlg(ev){const k=ev.ck||{};const sets=LV().filter(e=>e.t==='set');
 dlg('Checklist · '+esc(shNome(ev))+' · '+fmt(sDt(ev)),`<fieldset class="gmus"><legend>Antes do show</legend>${CKI.map((t,i)=>`<label><input type="checkbox" data-ck="${i}"${(k.it||[]).includes(i)?' checked':''}> ${t}</label>`).join('')}</fieldset>
 <div class="acts"><label>Chegada<input type="time" id="kch" value="${esc(k.ch||'')}"></label><label>Som<select id="kso">${['','Nosso','Da casa','Misto'].map(x=>`<option${k.so===x?' selected':''}>${x}</option>`).join('')}</select></label></div>
 <label>Transporte<input id="ktr" value="${esc(k.tr||'')}" placeholder="quem leva o quê, carona, van…"></label>
 <label>Contato na casa no dia<input id="kct" value="${esc(k.ct||'')}" placeholder="nome e telefone"></label>
 <label>Setlist<select id="kse"><option value="">—</option>${sets.map(s=>`<option value="${s.id}"${k.se===s.id?' selected':''}>${esc(s.f.nome)}</option>`).join('')}</select></label>
 <label>Observações<textarea id="kob" rows="2">${esc(k.ob||'')}</textarea></label><div class="acts"><button class="btn" id="kok" type="button">Salvar</button></div>`);
 $('#kok').onclick=async()=>{await add({...ev,ck:{it:[...$$('[data-ck]')].filter(i=>i.checked).map(i=>+i.dataset.ck),ch:$('#kch').value,so:$('#kso').value,tr:$('#ktr').value.trim(),ct:$('#kct').value.trim(),se:$('#kse').value,ob:$('#kob').value.trim()}});closeDlg();rerender()}}
function gcal(e){const d=sDt(e).replace(/-/g,''),c=casaOf(e);let dates;
 if(e.hora){const [h,m]=e.hora.split(':').map(Number),t2=new Date(2000,0,1,h+3,m);dates=`${d}T${e.hora.replace(':','')}00/${t2.getDate()>1?(()=>{const x=new Date(sDt(e)+'T12:00');x.setDate(x.getDate()+1);return x.toISOString().slice(0,10).replace(/-/g,'')})():d}T${String(t2.getHours()).padStart(2,'0')}${String(t2.getMinutes()).padStart(2,'0')}00`}
 else{const x=new Date(sDt(e)+'T12:00');x.setDate(x.getDate()+1);dates=`${d}/${x.toISOString().slice(0,10).replace(/-/g,'')}`}
 return'https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent('Lorenzo Blues Band · '+shNome(e))+'&dates='+dates+'&ctz=America/Sao_Paulo&details='+encodeURIComponent([e.form,e.txt].filter(Boolean).join(' · '))+'&location='+encodeURIComponent(c?(c.end||c.nome):(e.local||''))}
const hasVid=d=>{const V=vids();return[...V.shows,...V.sessoes,...V.arquivo].some(s=>s.data===d)};
function jumpVid(d){const V=vids(),tab=V.shows.some(s=>s.data===d&&s.sets.length)?'shows':V.shows.some(s=>s.data===d)?'musicas':V.sessoes.some(s=>s.data===d)?'outros':V.arquivo.some(s=>s.data===d)?'arq':null;if(!tab)return;
 vdF=tab;vdB='';VF.loc.clear();VF.mus.clear();VF.de=VF.ate='';show('videos');history.replaceState(null,'','#videos');
 setTimeout(()=>{const h=[...$$('#v-videos .vgrp h3')].find(h=>h.textContent.includes(fmt(d))||h.textContent.includes(fmtA(d)));if(h)h.scrollIntoView({behavior:'smooth',block:'start'})},120)}
function showLi(e){const past=sDt(e)<TODAY(),cc=can('cache'),k=e.ck||{};
 return`<li class="${e.sit==='Cancelado'?'strike':''}"><b>${fmt(sDt(e))}</b>${e.hora?' '+esc(e.hora):''} · ${esc(shNome(e))} · ${esc(e.form||'')}${cc?' · R$ '+esc(e.cache||'?'):''} · ${esc(e.sit||'')}${VIA(e)}${e.txt?`<div class="meta">${esc(e.txt)}</div>`:''}${LV().filter(n=>n.t==='nota'&&n.show===e.id).map(n=>`<div class="meta">Nota: ${esc(n.txt)}${VIA(n)}${can('agenda')?` <button class="btn ghost sm" data-nted="${esc(n.id)}" type="button">Editar</button> <button class="btn ghost sm" data-xid="${esc(n.id)}" type="button">Apagar</button>`:''}</div>`).join('')}
 ${!past&&e.sit!=='Cancelado'?`<div class="meta">checklist ${(k.it||[]).length}/${CKI.length}</div>`:''}
 <div class="acts">${can('agenda')?`<button class="btn ghost sm" data-shed="${e.id}" type="button">Editar</button>`:''}${!past?`<button class="btn ghost sm" data-shck="${e.id}" type="button">Checklist</button><a class="btn ghost sm" href="${gcal(e)}" target="_blank" rel="noopener">Google Agenda</a>`:''}${past&&hasVid(sDt(e))?`<button class="btn ghost sm" data-shv="${esc(sDt(e))}" type="button">Vídeos</button>`:''}${ADM()?`<button class="btn ghost sm" data-shfin="${e.id}" type="button">Financeiro</button>`:''}</div></li>`}
function posPend(){return LV().filter(e=>e.t==='show'&&e.sit!=='Cancelado'&&sDt(e)<TODAY()&&sDt(e)>=ISO(Date.now()-60*864e5)&&casaOf(e)&&!LV().some(p=>p.t==='posshow'&&String(p.casa)===String(e.casa)&&p.d>=sDt(e)))}

/* ================= HISTÓRICO, CASAS, BUSCA, MODELOS ================= */
function casaDlg(c){const F=[['nome','Nome'],['bairro','Bairro'],['cidade','Cidade'],['tipo','Tipo (bar, pub, casa de show…)'],['ig','Instagram'],['contato','WhatsApp / telefone / e-mail'],['prog','Quem cuida da programação'],['site','Site'],['end','Endereço'],['estilos','Estilos que tocam'],['como','Como agendar'],['pag','Pagamento (cachê, bilheteria, couvert)'],['obs','Observações']];
 dlg(c?'Editar casa · '+esc(c.nome):'Cadastrar casa',F.map(([k,t])=>k==='obs'?`<label>${t}<textarea id="cf_${k}" rows="2">${esc(c&&c[k]||'')}</textarea></label>`:`<label>${t}<input id="cf_${k}" value="${esc(c&&c[k]||'')}"></label>`).join('')+`<p class="meta" id="cfmsg"></p><div class="acts"><button class="btn" id="cfok" type="button">Salvar</button></div>`);
 $('#cfok').onclick=async()=>{const f={};F.forEach(([k])=>{const v=$('#cf_'+k).value.trim();if(!c||v!==(c[k]||''))f[k]=v});if(!c&&!f.nome){$('#cfmsg').textContent='Preencha o nome.';return}
  if(!c&&casas.some(x=>x.nome.toLowerCase()===f.nome.toLowerCase())){$('#cfmsg').textContent='Já existe uma casa com esse nome.';return}
  const id=c?c.id:nid('n');if(!c){f.regiao=f.cidade||'';f.st='A fazer'}await add({t:'casa',casa:id,d:TODAY(),f});closeDlg();if(!c)kpis();rerender();if(!c){show('mapa');$('#side').innerHTML=ficha(casas.find(x=>x.id===id))}}}
const tplDef={prop:'Olá, pessoal do {casa}! Aqui é {eu}, da Lorenzo Blues Band: blues e blues-rock do Rio, em quarteto com bateria, trio ou duo.\n\n{gancho}\n\nGostaríamos de propor uma data em 2027. Vídeos e repertório: {site}\n\nPodemos conversar? Obrigado!',
 fu:'Olá, pessoal do {casa}! Aqui é {eu}, da Lorenzo Blues Band. Passando para retomar a conversa sobre uma data para a gente tocar aí em 2027. Vídeos e repertório: {site}\n\nFico no aguardo. Obrigado!'};
const tplTxt=k=>(CF()['tpl:'+k])||tplDef[k];
function gancho(c){const b=(c.bandas||'').split(/\s*[|,;]\s*/).map(x=>x.replace(/\s*[—-].*$/,'').trim()).filter(x=>x&&!x.startsWith('@'))[0];
 return c.sm?'Vi que a casa ainda não tem música ao vivo e acho que uma noite de blues combinaria muito com o espaço. Levamos nosso próprio som, só precisamos de uma tomada, e topamos fazer uma noite de teste.'
  :b?`Acompanho a programação de vocês (vi o show de ${b}) e acho que o nosso som combina com o público da casa.`
  :c.estilos?`Vi que a casa recebe ${c.estilos.split(/[,;]/)[0].trim()} e acho que o nosso som combina com o público de vocês.`:'Acho que o nosso som combina com a casa.'}
const msgT=(c,k)=>tplTxt(k||'prop').replace(/\{casa\}/g,c.nome).replace(/\{eu\}/g,NOME[user]||user).replace(/\{gancho\}/g,gancho(c)).replace(/\{site\}/g,'https://lorenzobluesband.github.io');
function buscaInit(){if($('#gbusca'))return;const nav=$('nav');const w=document.createElement('div');w.className='gbw wrap';
 w.innerHTML='<input id="gbusca" type="search" placeholder="Buscar casa, contato, show, vídeo, música…" autocomplete="off"><div id="gbres" class="gbres" hidden></div>';nav.after(w);
 const inp=$('#gbusca'),res=$('#gbres');
 inp.oninput=()=>{const q=inp.value.trim().toLowerCase();if(q.length<2){res.hidden=true;return}const out=[];const has=(...v)=>v.join(' ').toLowerCase().includes(q);
  casas.filter(c=>has(c.nome,c.bairro,c.ig,c.contato,c.prog,c.cidade)).slice(0,8).forEach(c=>out.push(`<a href="#" data-go="${c.id}"><span class="tag">casa</span> ${esc(c.nome)} <span class="meta">${esc(c.bairro||c.cidade||'')}</span></a>`));
  LV().filter(e=>['contato','resposta','nota','posshow','anot'].includes(e.t)&&has(e.txt||'')).slice(-6).reverse().forEach(e=>{const c=casaOf(e);if(c)out.push(`<a href="#" data-go="${c.id}"><span class="tag">${esc(TIPOS[e.t]||'anotação')}</span> ${esc(c.nome)} · ${fmt(e.d)} <span class="meta">${esc((e.txt||'').slice(0,60))}</span></a>`)});
  LV().filter(e=>e.t==='show'&&has(shNome(e),e.txt||'',fmt(sDt(e)))).slice(0,5).forEach(e=>out.push(`<a href="#" data-bshow="1"><span class="tag">show</span> ${fmt(sDt(e))} · ${esc(shNome(e))}</a>`));
  const V=vids();[...V.shows.flatMap(s=>[...s.sets,...s.musicas].map(v=>[v,s])),...V.arquivo.flatMap(s=>s.videos.map(v=>[v,s])),...V.sessoes.flatMap(s=>s.videos.map(v=>[v,s]))].filter(([v,s])=>has(v.t,s.casa)).slice(0,6).forEach(([v,s])=>out.push(`<a href="#" data-shv="${esc(s.data)}"><span class="tag">vídeo</span> ${esc(v.t)} <span class="meta">${esc(fmtA(s.data))} · ${esc(s.casa)}</span></a>`));
  LV().filter(e=>e.t==='mus'&&has(e.f.nome,e.f.art||'')).slice(0,5).forEach(e=>out.push(`<a href="#" data-brep="1"><span class="tag">música</span> ${esc(e.f.nome)} <span class="meta">${esc(e.f.art||'')}${e.f.tom?' · '+esc(e.f.tom):''}</span></a>`));
  res.innerHTML=out.length?out.join(''):'<p class="meta">Nada encontrado.</p>';res.hidden=false};
 res.addEventListener('click',e=>{const a=e.target.closest('a');if(!a)return;e.preventDefault();res.hidden=true;inp.value='';if(a.dataset.bshow){show('agenda');history.replaceState(null,'','#agenda')}if(a.dataset.brep){show('repertorio');history.replaceState(null,'','#repertorio')}},true);
 document.addEventListener('click',e=>{if(!e.target.closest('.gbw'))res.hidden=true})}

/* ================= REPERTÓRIO ================= */
let rpQ='';
function musDlg(ev){const f=ev?ev.f:{};
 dlg(ev?'Editar música':'Nova música',`<label>Nome<input id="rn" value="${esc(f.nome||'')}"></label><label>Artista / versão de<input id="ra" value="${esc(f.art||'')}" placeholder="ex.: B.B. King, ou autoral"></label>
 <div class="acts"><label>Tom<input id="rto" value="${esc(f.tom||'')}" placeholder="ex.: A, Em"></label><label>Quem canta<input id="rv" value="${esc(f.voz||'')}"></label></div>
 <label>Link (letra, cifra, referência)<input id="rl" value="${esc(f.link||'')}"></label><label>Observações<textarea id="ro" rows="2">${esc(f.obs||'')}</textarea></label>
 <p class="meta" id="rmsg"></p><div class="acts"><button class="btn" id="rok" type="button">Salvar</button>${ev?'<button class="btn ghost" id="rdel" type="button">Apagar</button>':''}</div>`);
 $('#rok').onclick=async()=>{const n=$('#rn').value.trim();if(!n){$('#rmsg').textContent='Preencha o nome.';return}
  await add({...(ev||{id:nid('mus')}),t:'mus',casa:'-',d:ev?ev.d:TODAY(),f:{nome:n,art:$('#ra').value.trim(),tom:$('#rto').value.trim(),voz:$('#rv').value.trim(),link:$('#rl').value.trim(),obs:$('#ro').value.trim()}});closeDlg();drawRep()};
 if(ev)$('#rdel').onclick=async e=>{if(e.target.dataset.ok){await add({...ev,x:1});closeDlg();drawRep()}else{e.target.dataset.ok=1;e.target.textContent='Confirmar: apagar'}}}
const musAll=()=>LV().filter(e=>e.t==='mus').sort((a,b)=>a.f.nome.localeCompare(b.f.nome));
function setDlg(ev){let it=ev?[...ev.f.itens]:[];const M=Object.fromEntries(musAll().map(m=>[m.id,m]));const shows=LV().filter(e=>e.t==='show'&&e.sit!=='Cancelado').sort((a,b)=>sDt(b).localeCompare(sDt(a)));
 dlg(ev?'Editar setlist':'Novo setlist',`<label>Nome<input id="sn" value="${esc(ev?ev.f.nome:'')}" placeholder="ex.: Bistrô 23/01"></label>
 <label>Show da agenda (opcional)<select id="ssh"><option value="">—</option>${shows.map(s=>`<option value="${s.id}"${ev&&ev.f.sid===s.id?' selected':''}>${fmt(sDt(s))} · ${esc(shNome(s))}</option>`).join('')}</select></label>
 <h4>Músicas</h4><ol id="sit" class="setl"></ol><div class="acts"><select id="sadd"><option value="">+ adicionar música…</option>${musAll().map(m=>`<option value="${m.id}">${esc(m.f.nome)}${m.f.tom?' ('+esc(m.f.tom)+')':''}</option>`).join('')}</select><button class="btn ghost sm" id="sbrk" type="button">+ intervalo</button></div>
 <label>Observações<textarea id="so" rows="2">${esc(ev?ev.f.obs||'':'')}</textarea></label><p class="meta" id="smsg"></p>
 <div class="acts"><button class="btn" id="sok" type="button">Salvar</button>${ev?'<button class="btn ghost" id="sdel" type="button">Apagar</button>':''}</div>`);
 const draw=()=>{$('#sit').innerHTML=it.map((id,i)=>`<li>${id==='--'?'<i>— intervalo —</i>':esc(M[id]?M[id].f.nome:'(música apagada)')+(M[id]&&M[id].f.tom?` <span class="meta">${esc(M[id].f.tom)}</span>`:'')} <span class="acts"><button type="button" class="btn ghost sm" data-su="${i}">↑</button><button type="button" class="btn ghost sm" data-sd="${i}">↓</button><button type="button" class="btn ghost sm" data-sx="${i}">✕</button></span></li>`).join('')||'<p class="meta">Nenhuma música ainda.</p>'};draw();
 $('#sit').onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=+(b.dataset.su??b.dataset.sd??b.dataset.sx);if(b.dataset.sx!=null)it.splice(i,1);else{const j=b.dataset.su!=null?i-1:i+1;if(j<0||j>=it.length)return;[it[i],it[j]]=[it[j],it[i]]}draw()};
 $('#sadd').onchange=e=>{if(e.target.value){it.push(e.target.value);e.target.value='';draw()}};$('#sbrk').onclick=()=>{it.push('--');draw()};
 $('#sok').onclick=async()=>{const n=$('#sn').value.trim();if(!n){$('#smsg').textContent='Dê um nome ao setlist.';return}await add({...(ev||{id:nid('set')}),t:'set',casa:'-',d:ev?ev.d:TODAY(),f:{nome:n,sid:$('#ssh').value,itens:it,obs:$('#so').value.trim()}});closeDlg();drawRep()};
 if(ev)$('#sdel').onclick=async e=>{if(e.target.dataset.ok){await add({...ev,x:1});closeDlg();drawRep()}else{e.target.dataset.ok=1;e.target.textContent='Confirmar: apagar'}}}
function setLines(s){const M=Object.fromEntries(LV().filter(e=>e.t==='mus').map(m=>[m.id,m]));let n=0;return s.f.itens.map(id=>id==='--'?{brk:1}:{n:++n,nome:M[id]?M[id].f.nome:'?',tom:M[id]?M[id].f.tom:'',voz:M[id]?M[id].f.voz:''})}
function palco(s){const o=document.createElement('div');o.className='palco';o.innerHTML=`<button class="btn" type="button" id="pclose">Fechar</button><h2>${esc(s.f.nome)}</h2><ol>${setLines(s).map(l=>l.brk?'<li class="brk">— intervalo —</li>':`<li><span>${esc(l.nome)}</span><b>${esc(l.tom||'')}</b></li>`).join('')}</ol>`;document.body.appendChild(o);o.querySelector('#pclose').onclick=()=>o.remove()}
function imprimir(s){const w=window.open('','_blank');if(!w)return;w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(s.f.nome)}</title><style>body{font:28px/1.5 Arial,sans-serif;margin:30px}h1{font-size:34px}li{margin:4px 0}b{float:right}.brk{list-style:none;color:#777;font-style:italic}</style><h1>${esc(s.f.nome)}</h1><ol>${setLines(s).map(l=>l.brk?'<li class="brk">— intervalo —</li>':`<li>${esc(l.nome)} <b>${esc(l.tom||'')}</b></li>`).join('')}</ol><script>print()<\/script>`);w.document.close()}
function drawRep(){const el=$('#v-repertorio');if(!el)return;const q=rpQ.toLowerCase(),ed=can('repert');
 const M=musAll().filter(m=>!q||[m.f.nome,m.f.art,m.f.voz,m.f.tom].join(' ').toLowerCase().includes(q)),S=LV().filter(e=>e.t==='set').sort((a,b)=>(b.v||0)-(a.v||0));
 el.innerHTML=`<div class="cols"><div><h3>Setlists</h3>${ed?'<div class="acts"><button class="btn sm" id="rsadd" type="button">+ Novo setlist</button></div>':''}
 ${S.length?`<ul class="tl">${S.map(s=>{const sh=s.f.sid&&evById(s.f.sid);return`<li><b>${esc(s.f.nome)}</b> <span class="meta">${s.f.itens.filter(x=>x!=='--').length} músicas${sh?' · '+fmt(sDt(sh))+' '+esc(shNome(sh)):''}</span><div class="acts"><button class="btn sm" data-rpal="${s.id}" type="button">Modo palco</button><button class="btn ghost sm" data-rpri="${s.id}" type="button">Imprimir</button>${ed?`<button class="btn ghost sm" data-rsed="${s.id}" type="button">Editar</button>`:''}</div></li>`}).join('')}</ul>`:'<p class="meta">Nenhum setlist ainda.</p>'}</div>
 <div class="wide"><h3>Músicas (${musAll().length})</h3><div class="acts"><input id="rpq" type="search" placeholder="buscar música, artista, tom" value="${esc(rpQ)}">${ed?'<button class="btn sm" id="rmadd" type="button">+ Nova música</button>':''}</div>
 <p class="meta">Lista inicial montada a partir dos vídeos. Confira artistas e preencha tom e quem canta.</p>
 <div class="scroll"><table class="stack"><tr><th>Música</th><th>Artista</th><th>Tom</th><th>Voz</th><th></th></tr>${M.map(m=>`<tr><td data-l="Música">${m.f.link?`<a href="${esc(m.f.link)}" target="_blank" rel="noopener">${esc(m.f.nome)}</a>`:esc(m.f.nome)}${m.f.obs?`<div class="meta">${esc(m.f.obs)}</div>`:''}</td><td data-l="Artista">${esc(m.f.art||'')}</td><td data-l="Tom">${esc(m.f.tom||'')}</td><td data-l="Voz">${esc(m.f.voz||'')}</td><td>${ed?`<button class="btn ghost sm" data-rmed="${m.id}" type="button">Editar</button>`:''}</td></tr>`).join('')}</table></div></div></div>`;
 const qi=$('#rpq');qi.oninput=()=>{rpQ=qi.value;const p=qi.selectionStart;drawRep();const n=$('#rpq');n.focus();n.setSelectionRange(p,p)};
 if(ed){$('#rsadd').onclick=()=>setDlg();$('#rmadd').onclick=()=>musDlg()}
 el.querySelectorAll('[data-rmed]').forEach(b=>b.onclick=()=>musDlg(evById(b.dataset.rmed)));el.querySelectorAll('[data-rsed]').forEach(b=>b.onclick=()=>setDlg(evById(b.dataset.rsed)));
 el.querySelectorAll('[data-rpal]').forEach(b=>b.onclick=()=>palco(evById(b.dataset.rpal)));el.querySelectorAll('[data-rpri]').forEach(b=>b.onclick=()=>imprimir(evById(b.dataset.rpri)))}

/* ================= VÍDEOS: flyer pelo painel e reels ================= */
const flyCache={};
async function flyLoad(){for(const im of $$('img[data-ghf]')){const p=im.dataset.ghf;if(!flyCache[p]){flyCache[p]=(async()=>{const g=await ghGet(p);if(!g)return'';const o=await dec(JSON.parse(g.txt));const bin=atob(o.b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return URL.createObjectURL(new Blob([u],{type:'image/jpeg'}))})().catch(()=>'')}
 const url=await flyCache[p];if(url){im.src=url;const b=im.closest('[data-fly]');if(b)b.dataset.fly=url}}}
function resizeImg(file){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const s=Math.min(1,900/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);c.getContext('2d').drawImage(im,0,0,c.width,c.height);ok(c.toDataURL('image/jpeg',.82).split(',')[1])};im.onerror=no;im.src=r.result};r.onerror=no;r.readAsDataURL(file)})}
async function flyUp(file){if(!D.sync||!D.sync.token)throw new Error('sem sincronização');const b=await resizeImg(file),p='flyers/'+nid('f')+'.enc';await ghPut(p,JSON.stringify(await enc({b64:b})),null,'painel: flyer');return'gh:'+p}
const vmOf=id=>LV().find(e=>e.t==='vmark'&&e.vid===id);
const vmTag=id=>{const m=vmOf(id);return m?`${m.post?'<span class="tag ok">já virou post</span>':''}${m.tr?`<div class="meta">✂ ${esc(m.tr)}</div>`:''}`:''};
function vmDlg(id){const m=vmOf(id)||{};dlg('Reels e posts',`<label class="keep"><input type="checkbox" id="vmp"${m.post?' checked':''}> Já virou post</label>
 <label>Trechos para reels<textarea id="vmt" rows="3" placeholder="ex.: 2:10–2:40 solo; 5:05–5:30 refrão com o público">${esc(m.tr||'')}</textarea></label><div class="acts"><button class="btn" id="vmok" type="button">Salvar</button></div>`);
 $('#vmok').onclick=async()=>{await add({id:'vm-'+id,t:'vmark',casa:'-',d:TODAY(),vid:id,post:$('#vmp').checked,tr:$('#vmt').value.trim()});closeDlg();drawVideos()}}

/* ================= FINANCEIRO (só Lorenzo; cifrado com chave derivada da senha dele) ================= */
let FIN=null,FSHA=null,FK=null,finSt='',finAno=String(new Date().getFullYear());
const fW=()=>sessionStorage.getItem('lbb-f')||localStorage.getItem('lbb-f');
const aesK=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
async function aesE(k,obj){const iv=crypto.getRandomValues(new Uint8Array(12));return{iv:b64e(iv),data:b64e(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,typeof obj==='string'?new TextEncoder().encode(obj):obj))}}
async function finLoad(){if(!ADM())return;const W=fW();if(!W){finSt='nokey';return}if(!D.sync||!D.sync.token){finSt='nosync';return}
 try{const g=await ghGet('fin.enc.json');const wk=await aesK(b64(W));
  if(!g){FK=crypto.getRandomValues(new Uint8Array(32));FIN={l:[]};FSHA=null}
  else{const o=JSON.parse(g.txt);FSHA=g.sha;FK=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(o.w.iv)},wk,b64(o.w.data)));FIN=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(o.iv)},await aesK(FK),b64(o.data))))}
  finSt='ok'}catch(e){finSt='erro'}}
async function finSave(W,tries=3){const w=W||fW(),o=await aesE(await aesK(FK),JSON.stringify(FIN));o.w=await aesE(await aesK(b64(w)),FK);
 try{FSHA=await ghPut('fin.enc.json',JSON.stringify(o),FSHA,'painel: financeiro')}
 catch(e){if(!/gh (409|422)/.test(e.message)||tries<1)throw e;const meu=FIN.l;await finLoad();if(finSt!=='ok')throw new Error('financeiro ilegível: nada foi gravado');FIN.l=merge(FIN.l.map(r=>({d:'',...r})),meu.map(r=>({d:'',...r})));return finSave(W,tries-1)}}
const finL=()=>(FIN?FIN.l:[]).filter(LIVE);
const finOf=sid=>finL().find(r=>r.tipo==='show'&&r.sid===sid);
function finCalc(sh,r){const cache=num(r?r.cache:sh.cache),custos=(r&&r.custos||[]).reduce((a,c)=>a+num(c.val),0),liq=cache-custos,mus=(r&&r.mus)||[];return{cache,custos,liq,mus,receb:r&&r.receb,pagos:mus.filter(m=>m.pago).length}}
async function finPut(rec){rec.v=Date.now();FIN.l=FIN.l.filter(x=>x.id!==rec.id);FIN.l.push(rec);await finSave()}
function finDlg(sid){const sh=evById(sid);if(!sh)return;const r=finOf(sid)||{id:nid('fin'),tipo:'show',sid};const M=membros(vids());const cur=r.mus||[['lorenzo','Marcell'],['thiago','Thiago'],['levy','Levy'],['cesar','Cesar']].map(([k,n])=>({k,nome:n,val:'',pago:false}));
 dlg('Financeiro · '+esc(shNome(sh))+' · '+fmt(sDt(sh)),`<div class="acts"><label>Cachê total (R$)<input id="fca" inputmode="decimal" value="${esc(r.cache!=null?r.cache:(sh.cache||''))}"></label><label>Recebido em<input type="date" id="frc" value="${esc(r.receb||'')}"></label></div>
 <label>Custos (um por linha: descrição; valor)<textarea id="fcu" rows="3" placeholder="Uber ida e volta; 120&#10;Aluguel de bateria; 150">${esc((r.custos||[]).map(c=>c.d+'; '+c.val).join('\n'))}</textarea></label>
 <h4>Divisão</h4><fieldset class="gmus" id="fmus">${M.map(([k,n])=>{const m=cur.find(x=>x.k===k);return`<label class="fmrow"><input type="checkbox" data-fk="${esc(k)}" data-fn="${esc(n)}"${m?' checked':''}> <span>${esc(n)}</span> <input class="fval" data-fv="${esc(k)}" inputmode="decimal" value="${esc(m?m.val:'')}" placeholder="R$"> <span class="meta">pago</span> <input type="checkbox" data-fp="${esc(k)}"${m&&m.pago?' checked':''}></label>`}).join('')}</fieldset>
 <div class="acts"><button class="btn ghost sm" id="fdiv" type="button">Dividir igual o líquido</button><span class="meta" id="fliq"></span></div>
 <label>Observações<input id="fob" value="${esc(r.obs||'')}"></label><div class="acts"><button class="btn" id="fok" type="button">Salvar</button></div>`);
 const cus=()=>$('#fcu').value.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{const i=l.lastIndexOf(';');return i<0?{d:l,val:num(l)}:{d:l.slice(0,i).trim(),val:num(l.slice(i+1))}});
 const liq=()=>num($('#fca').value)-cus().reduce((a,c)=>a+c.val,0);const upd=()=>$('#fliq').textContent='Líquido: '+brl(liq());upd();$('#fca').oninput=upd;$('#fcu').oninput=upd;
 $('#fdiv').onclick=()=>{const on=[...$$('[data-fk]')].filter(i=>i.checked);if(!on.length)return;const v=Math.floor(liq()/on.length*100)/100;on.forEach(i=>$(`[data-fv="${i.dataset.fk}"]`).value=String(v).replace('.',','))};
 $('#fok').onclick=async()=>{const rec={...r,cache:$('#fca').value.trim(),receb:$('#frc').value,custos:cus(),obs:$('#fob').value.trim(),mus:[...$$('[data-fk]')].filter(i=>i.checked).map(i=>({k:i.dataset.fk,nome:i.dataset.fn,val:$(`[data-fv="${i.dataset.fk}"]`).value.trim(),pago:$(`[data-fp="${i.dataset.fk}"]`).checked}))};
  $('#fok').textContent='Salvando…';try{await finPut(rec);closeDlg();drawFin()}catch(e){$('#fok').textContent='Erro ao salvar: tente de novo'}}}
function movDlg(r){r=r||{id:nid('mov'),tipo:'mov',data:TODAY(),desc:'',val:'',sent:'saida'};
 dlg(r.desc?'Editar lançamento':'Novo lançamento',`<div class="acts"><label>Data<input type="date" id="ld" value="${esc(r.data)}"></label><label>Tipo<select id="ls"><option value="saida"${r.sent==='saida'?' selected':''}>Saída (despesa)</option><option value="entrada"${r.sent==='entrada'?' selected':''}>Entrada</option></select></label></div>
 <label>Descrição<input id="lde" value="${esc(r.desc)}" placeholder="ex.: cordas, impressão de flyer, ensaio"></label><label>Valor (R$)<input id="lv" inputmode="decimal" value="${esc(r.val)}"></label>
 <div class="acts"><button class="btn" id="lok" type="button">Salvar</button>${r.desc?'<button class="btn ghost" id="ldel" type="button">Apagar</button>':''}</div>`);
 $('#lok').onclick=async()=>{await finPut({...r,data:$('#ld').value,sent:$('#ls').value,desc:$('#lde').value.trim(),val:$('#lv').value.trim()});closeDlg();drawFin()};
 if(r.desc)$('#ldel').onclick=async()=>{await finPut({...r,x:1});closeDlg();drawFin()}}
function finRows(){const shows=LV().filter(e=>e.t==='show'&&e.sit!=='Cancelado'&&sDt(e).startsWith(finAno)).sort((a,b)=>sDt(a).localeCompare(sDt(b)));return shows.map(s=>({s,c:finCalc(s,finOf(s.id))}))}
function finCSV(){const R=finRows(),L=[['data','local','cachê','custos','líquido','recebido em','parte do Marcell','músicos pagos']];
 R.forEach(({s,c})=>L.push([sDt(s),shNome(s),c.cache,c.custos,c.liq,c.receb||'',num((c.mus.find(m=>m.k==='lorenzo')||{}).val),c.pagos+'/'+c.mus.length]));
 finL().filter(r=>r.tipo==='mov'&&(r.data||'').startsWith(finAno)).forEach(r=>L.push([r.data,'Lançamento: '+r.desc,r.sent==='entrada'?num(r.val):'',r.sent==='saida'?num(r.val):'','','','','']));
 const csv='﻿'+L.map(l=>l.map(x=>`"${String(x).replace(/"/g,'""')}"`).join(';')).join('\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`financeiro_lbb_${finAno}.csv`;a.click()}
async function drawFin(){const el=$('#v-financeiro');if(!el||!ADM())return;
 if(!FIN&&finSt!=='nokey'&&finSt!=='nosync'){el.innerHTML='<p class="meta">Abrindo o financeiro…</p>';await finLoad()}
 if(finSt==='nokey'){el.innerHTML='<p>Por segurança, o financeiro abre só com a sua senha. Saia e entre de novo digitando a senha (uma vez por aparelho).</p><button class="btn" type="button" onclick="document.getElementById(\'out\').click()">Sair e entrar de novo</button>';return}
 if(finSt!=='ok'){el.innerHTML='<p class="meta">Não consegui abrir o financeiro (sem sincronização ou erro de rede). Tente recarregar.</p>';return}
 const R=finRows(),mv=finL().filter(r=>r.tipo==='mov'&&(r.data||'').startsWith(finAno)).sort((a,b)=>a.data.localeCompare(b.data)),hoje=TODAY();
 const tot={cache:0,custos:0,liq:0,areceber:0,apagar:0,eu:0};R.forEach(({s,c})=>{tot.cache+=c.cache;tot.custos+=c.custos;tot.liq+=c.liq;if(sDt(s)<hoje&&!c.receb)tot.areceber+=c.cache;c.mus.forEach(m=>{if(m.k==='lorenzo')tot.eu+=num(m.val);else if(!m.pago)tot.apagar+=num(m.val)})});
 const ent=mv.filter(r=>r.sent==='entrada').reduce((a,r)=>a+num(r.val),0),sai=mv.filter(r=>r.sent==='saida').reduce((a,r)=>a+num(r.val),0);
 const anos=[...new Set([String(new Date().getFullYear()),String(new Date().getFullYear()+1),...LV().filter(e=>e.t==='show').map(e=>sDt(e).slice(0,4))].filter(Boolean))].sort();
 const mes={};R.forEach(({s,c})=>{const m=sDt(s).slice(5,7);mes[m]=mes[m]||{n:0,c:0,cu:0,l:0};mes[m].n++;mes[m].c+=c.cache;mes[m].cu+=c.custos;mes[m].l+=c.liq});
 el.innerHTML=`<p class="meta">Visível só para você. Os dados ficam cifrados com uma chave que só a sua senha abre.</p>
 <div class="acts"><label>Ano <select id="fano">${anos.map(a=>`<option${a===finAno?' selected':''}>${a}</option>`).join('')}</select></label><button class="btn sm" id="fmov" type="button">+ Lançamento avulso</button><button class="btn ghost sm" id="fcsv" type="button">Baixar planilha (CSV)</button></div>
 <div class="kpis fk">${[[brl(tot.cache),'cachês de shows'],[brl(tot.custos+sai),'custos e despesas'],[brl(tot.liq+ent-sai),'líquido da banda'],[brl(tot.eu),'sua parte'],[brl(tot.areceber),'a receber (shows passados)'],[brl(tot.apagar),'a pagar aos músicos']].map(([a,t])=>`<div><b>${a}</b>${t}</div>`).join('')}</div>
 <h3>Shows de ${finAno}</h3>${R.length?`<div class="scroll"><table class="stack"><tr><th>Data</th><th>Local</th><th>Cachê</th><th>Custos</th><th>Líquido</th><th>Recebido</th><th>Músicos pagos</th><th></th></tr>${R.map(({s,c})=>`<tr><td data-l="Data">${fmt(sDt(s))}</td><td data-l="Local">${esc(shNome(s))}</td><td data-l="Cachê">${brl(c.cache)}</td><td data-l="Custos">${brl(c.custos)}</td><td data-l="Líquido">${brl(c.liq)}</td><td data-l="Recebido">${c.receb?fmt(c.receb):(sDt(s)<hoje?'<span class="sit fu">pendente</span>':'—')}</td><td data-l="Pagos">${c.mus.length?c.pagos+'/'+c.mus.length:'—'}</td><td><button class="btn ghost sm" data-shfin="${s.id}" type="button">Lançar</button></td></tr>`).join('')}</table></div>`:'<p class="meta">Nenhum show neste ano.</p>'}
 <h3>Por mês</h3>${Object.keys(mes).length?`<div class="scroll"><table><tr><th>Mês</th><th>Shows</th><th>Cachês</th><th>Custos</th><th>Líquido</th></tr>${Object.keys(mes).sort().map(m=>`<tr><td>${MESF[+m-1]}</td><td>${mes[m].n}</td><td>${brl(mes[m].c)}</td><td>${brl(mes[m].cu)}</td><td>${brl(mes[m].l)}</td></tr>`).join('')}</table></div>`:''}
 <h3>Lançamentos avulsos</h3>${mv.length?`<ul class="tl">${mv.map(r=>`<li><b>${fmt(r.data)}</b> · ${esc(r.desc)} · ${r.sent==='entrada'?'+':'−'} ${brl(num(r.val))} <button class="btn ghost sm" data-fmov="${r.id}" type="button">Editar</button></li>`).join('')}</ul>`:'<p class="meta">Nenhum lançamento.</p>'}`;
 $('#fano').onchange=e=>{finAno=e.target.value;drawFin()};$('#fmov').onclick=()=>movDlg();$('#fcsv').onclick=finCSV;
 el.querySelectorAll('[data-fmov]').forEach(b=>b.onclick=()=>movDlg(finL().find(r=>r.id===b.dataset.fmov)))}

/* ================= CONFIGURAÇÕES (só Lorenzo) ================= */
let pubUsers=null;
/* senha sempre sorteada (20 caracteres, ~99 bits): o arquivo é público, senha curta seria adivinhada */
function genSenha(){const A='abcdefghjkmnpqrstuvwxyz23456789';let s='';while(s.length<20){const x=crypto.getRandomValues(new Uint8Array(1))[0];if(x<248)s+=A[x%31]}return s.match(/.{5}/g).join('-')}
async function genEntry(pw){const it=200000,salt=crypto.getRandomValues(new Uint8Array(16)),base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
 const kek=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:it,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt']);
 const s=JSON.parse(sessionStorage.getItem('lbb-k')),iv=crypto.getRandomValues(new Uint8Array(12));
 return{salt:b64e(salt),iv:b64e(iv),key:b64e(await crypto.subtle.encrypt({name:'AES-GCM',iv},kek,b64(s[1])))}}
async function finW(pw){const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveBits']);
 return b64e(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode('lbb-fin-lorenzo'),iterations:200000,hash:'SHA-256'},base,256))}
const convLink=(u,e)=>location.origin+location.pathname+'#convite='+encodeURIComponent(btoa(JSON.stringify({u,e})));
function loginDlg(u){const novo=!u;
 dlg(novo?'Novo login':'Trocar senha · '+esc(NOME[u]||u),`${novo?`<label>Usuário (sem espaço, minúsculas)<input id="lgu" placeholder="ex.: rui"></label><label>Nome<input id="lgn" placeholder="ex.: Rui Nunes"></label>`:''}
 <label>Senha (sorteada)<input id="lgp" readonly value="${genSenha()}"></label>
 <p class="meta">A senha é sorteada para ninguém conseguir adivinhar. Guarde no celular ou no navegador. ${u==='lorenzo'?'O financeiro é recifrado com a senha nova.':''}</p><p class="meta" id="lgmsg"></p><div class="acts"><button class="btn" id="lgok" type="button">Gerar</button></div><div id="lgout"></div>`);
 $('#lgok').onclick=async()=>{const uu=novo?$('#lgu').value.trim().toLowerCase():u,pw=$('#lgp').value.trim();
  if(!/^[a-z0-9_.-]{2,20}$/.test(uu)){$('#lgmsg').textContent='Usuário inválido (use letras minúsculas, números, ponto ou traço).';return}
  if(novo&&(NOME[uu]||(pubUsers||[]).includes(uu))){$('#lgmsg').textContent='Esse usuário já existe.';return}
  $('#lgok').disabled=true;$('#lgmsg').textContent='Gerando…';
  const e=await genEntry(pw),nome=novo?($('#lgn').value.trim()||uu):(NOME[u]||u);
  if(uu==='lorenzo'){if(!FIN)await finLoad();if(finSt!=='ok'){$('#lgok').disabled=false;$('#lgmsg').textContent='Antes de trocar a sua senha, saia e entre de novo digitando a atual (para não perder o financeiro).';return}const W=await finW(pw);await finSave(W);sessionStorage.setItem('lbb-f',W);if(localStorage.getItem('lbb-f'))localStorage.setItem('lbb-f',W)}
  await setCF('login:'+uu,{e,nome,em:TODAY()});if(novo){NOME[uu]=nome;await setCF('perm:'+uu,{...PD})}
  const link=convLink(uu,e);$('#lgmsg').textContent='';
  $('#lgout').innerHTML=`<p><b>Pronto.</b> Mande para ${esc(nome)} o link abaixo e, separado, a senha <b>${esc(pw)}</b>. O link abre o painel com o login já preparado neste aparelho dele; nos outros aparelhos a senha nova passa a valer quando eu publicar a próxima atualização.</p><textarea rows="3" readonly>${esc(link)}</textarea><div class="acts"><button class="btn ghost sm" id="lgcp" type="button">Copiar link</button></div>`;
  $('#lgcp').onclick=()=>navigator.clipboard.writeText(link).then(()=>$('#lgcp').textContent='Copiado');drawCfg()}}
function permDlg(u){const P=perm(u);
 dlg('Permissões · '+esc(NOME[u]||u),`<fieldset class="gmus"><legend>Abas que aparecem</legend>${TABS.map(([v,t])=>`<label><input type="checkbox" data-pt="${v}"${P.ocultas.includes(v)?'':' checked'}> ${t}</label>`).join('')}</fieldset>
 <fieldset class="gmus"><legend>O que pode fazer</legend>${Object.entries(PL).map(([k,t])=>`<label><input type="checkbox" data-pp="${k}"${P[k]?' checked':''}> ${t}</label>`).join('')}</fieldset>
 <p class="meta">Financeiro e Configurações são sempre só seus.</p><div class="acts"><button class="btn" id="pok" type="button">Salvar</button></div>`);
 $('#pok').onclick=async()=>{const o={ocultas:[...$$('[data-pt]')].filter(i=>!i.checked).map(i=>i.dataset.pt)};$$('[data-pp]').forEach(i=>o[i.dataset.pp]=i.checked);await setCF('perm:'+u,o);closeDlg();drawCfg()}}
function tplDlg(){dlg('Modelos de mensagem',`<p class="meta">Use {casa}, {eu}, {gancho} (frase automática sobre a casa) e {site}.</p>
 <label>Proposta (primeiro contato)<textarea id="tp1" rows="8">${esc(tplTxt('prop'))}</textarea></label><label>Follow-up<textarea id="tp2" rows="6">${esc(tplTxt('fu'))}</textarea></label>
 <div class="acts"><button class="btn" id="tpok" type="button">Salvar</button><button class="btn ghost" id="tpdef" type="button">Voltar ao padrão</button></div>`);
 $('#tpok').onclick=async()=>{await setCF('tpl:prop',$('#tp1').value);await setCF('tpl:fu',$('#tp2').value);closeDlg();drawCfg()};$('#tpdef').onclick=()=>{$('#tp1').value=tplDef.prop;$('#tp2').value=tplDef.fu}}
const LXN={contato:'Contato',resposta:'Resposta',show:'Show',posshow:'Pós-show',nota:'Nota',presenca:'Presença',indisp:'Indisponibilidade',mus:'Música',set:'Setlist',casa:'Casa',anot:'Anotação'};
async function drawCfg(){const el=$('#v-config');if(!el||!ADM())return;
 if(!pubUsers)try{pubUsers=Object.keys((await fetch('dados.enc.json',{cache:'no-store'}).then(r=>r.json())).users)}catch(e){pubUsers=Object.keys(NOME)}
 const C=CF(),U=[...new Set([...pubUsers,...Object.keys(C).filter(k=>k.startsWith('login:')).map(k=>k.slice(6))])];
 const lx=EV.filter(e=>e.x&&e.t!=='cfg').sort((a,b)=>(b.v||0)-(a.v||0));
 el.innerHTML=`<div class="cols"><div class="wide"><h3>Logins e permissões</h3><div class="acts"><button class="btn sm" id="cgnew" type="button">+ Novo login</button></div>
 <div class="scroll"><table class="stack"><tr><th>Usuário</th><th>Situação</th><th>Abas ocultas</th><th></th></tr>${U.map(u=>{const at=!(C['user:'+u]&&C['user:'+u].ativo===false),P=perm(u),lg=C['login:'+u];
  return`<tr><td data-l="Usuário"><b>${esc(NOME[u]||u)}</b> <span class="meta">${esc(u)}</span>${lg?`<div class="meta">senha trocada em ${fmt(lg.em)}</div>`:''}</td><td data-l="Situação">${u==='lorenzo'?'administrador':at?'ativo':'<span class="sit fu">desativado</span>'}</td><td data-l="Ocultas">${u==='lorenzo'?'—':esc(P.ocultas.map(v=>(TABS.find(t=>t[0]===v)||[v,v])[1]).join(', ')||'nenhuma')}</td>
  <td><div class="acts"><button class="btn ghost sm" data-cgpw="${esc(u)}" type="button">Trocar senha</button>${u!=='lorenzo'?`<button class="btn ghost sm" data-cgpm="${esc(u)}" type="button">Permissões</button><button class="btn ghost sm" data-cgat="${esc(u)}" data-v="${at?0:1}" type="button">${at?'Desativar':'Reativar'}</button>`:''}${lg?`<button class="btn ghost sm" data-cglk="${esc(u)}" type="button">Link de acesso</button>`:''}</div></td></tr>`}).join('')}</table></div>
 <p class="meta">Desativar bloqueia o painel para a pessoa assim que ela abrir de novo. Para cortar o acesso de vez (inclusive de aparelhos com login salvo), me peça para trocar a chave dos dados.</p></div>
 <div><h3>Mensagens prontas</h3><p class="meta">Textos usados no botão “Mensagem pronta”.</p><button class="btn ghost sm" id="cgtpl" type="button">Editar modelos</button></div>
 <div class="wide"><h3>Lixeira</h3>${lx.length?`<div class="scroll"><table class="stack"><tr><th>O quê</th><th>Detalhe</th><th>Apagado</th><th></th></tr>${lx.slice(0,80).map(e=>{const c=casaOf(e);return`<tr><td data-l="O quê">${esc(LXN[e.t]||e.t)}</td><td data-l="Detalhe">${esc(e.t==='show'?fmt(sDt(e))+' · '+shNome(e):e.t==='mus'||e.t==='set'?e.f.nome:e.t==='indisp'?fmt(e.data)+' · '+(NOME[e.quem]||e.quem):(c?c.nome+' · ':'')+(e.txt||'').slice(0,80))}</td><td data-l="Apagado">${fmt(ISO(e.v))}</td><td><button class="btn ghost sm" data-cgres="${e.id}" type="button">Restaurar</button></td></tr>`}).join('')}</table></div>`:'<p class="meta">Nada apagado.</p>'}<p class="meta">Vídeos excluídos ficam no botão “Excluídos” da aba Vídeos.</p></div></div>`;
 $('#cgnew').onclick=()=>loginDlg();$('#cgtpl').onclick=tplDlg;
 el.querySelectorAll('[data-cgpw]').forEach(b=>b.onclick=()=>loginDlg(b.dataset.cgpw));el.querySelectorAll('[data-cgpm]').forEach(b=>b.onclick=()=>permDlg(b.dataset.cgpm));
 el.querySelectorAll('[data-cgat]').forEach(b=>b.onclick=async()=>{await setCF('user:'+b.dataset.cgat,{ativo:b.dataset.v==='1'});drawCfg()});
 el.querySelectorAll('[data-cglk]').forEach(b=>b.onclick=()=>{const u=b.dataset.cglk,l=convLink(u,CF()['login:'+u].e);dlg('Link de acesso · '+esc(NOME[u]||u),`<p class="meta">Abre o painel com o login preparado. Precisa da senha que você definiu.</p><textarea rows="3" readonly>${esc(l)}</textarea>`)});
 el.querySelectorAll('[data-cgres]').forEach(b=>b.onclick=async()=>{const e=evById(b.dataset.cgres);await add({...e,x:0});drawCfg()})}

/* ---- novas abas ---- */
[['repertorio','Repertório'],['financeiro','Financeiro'],['config','Configurações']].forEach(([v,t])=>{const b=document.createElement('button');b.setAttribute('role','tab');b.dataset.v=v;b.textContent=t;nav.appendChild(b);
 const s=document.createElement('section');s.className='view';s.id='v-'+v;$('main.wrap').appendChild(s)});
const _render2=render;
render=function(){_render2();const v=$('.view.on').id.slice(2);if(v==='repertorio')drawRep();if(v==='financeiro')drawFin();if(v==='config')drawCfg()};

/* ---- cliques gerais ---- */
document.addEventListener('click',e=>{const t=e.target.closest('[data-nted]'),n=t&&evById(t.dataset.nted);if(!n)return;
 dlg('Nota do show',`<label>Nota<textarea id="ntx" rows="4">${esc(n.txt)}</textarea></label><div class="acts"><button class="btn" id="ntok" type="button">Salvar</button></div>`);$('#ntok').onclick=async()=>{await add({...n,txt:$('#ntx').value.trim()});closeDlg()}});
document.addEventListener('click',async e=>{const t=e.target.closest('[data-shed],[data-shck],[data-shv],[data-shfin],[data-xid],[data-hed],[data-casaed],[data-vmk]');if(!t)return;
 if(t.dataset.shed)showDlg(evById(t.dataset.shed));else if(t.dataset.shck)ckDlg(evById(t.dataset.shck));else if(t.dataset.shv)jumpVid(t.dataset.shv);
 else if(t.dataset.shfin){if(!FIN)await finLoad();if(finSt==='ok')finDlg(t.dataset.shfin);else{show('financeiro');history.replaceState(null,'','#financeiro')}}
 else if(t.dataset.vmk)vmDlg(t.dataset.vmk);
 else if(t.dataset.casaed!=null)casaDlg(casas.find(x=>String(x.id)===t.dataset.casaed));
 else if(t.dataset.hed){const ev=evById(t.dataset.hed),c=ev&&casaOf(ev);if(c)regDlg(c,ev.t,ev)}
 else if(t.dataset.xid){if(t.dataset.ok){const ev=evById(t.dataset.xid);if(ev)await add({...ev,x:1});rerender()}else{t.dataset.ok=1;t.textContent='Confirmar'}}});

const _start=start;
start=function(){loadF();_start();buscaInit();botaoLimpar();['casas','fest','edit','como'].forEach(syncFilters);render();material();badge();load().then(()=>{kpis();rerender()});setInterval(()=>{if(D.sync&&D.sync.token&&!document.hidden)tick()},120000);window.addEventListener('online',()=>{if(D.sync&&D.sync.token)tick()});
 $('#out').addEventListener('click',()=>{if(syncState==='ok'&&!unsent())localStorage.removeItem('lbb-ev')})}; /* ao sair, não deixa registros decifrados no aparelho */
const h=location.hash.slice(1);if(['hoje','contatos','agenda','numeros','videos','repertorio','financeiro','config'].includes(h))setTimeout(()=>{if($('#app').style.display==='block')show(h)},800);
})();
