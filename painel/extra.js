/* Painel LBB — recursos de trabalho: histórico de contatos, mensagem pronta, Hoje, Agenda, Números, viagem, pós-show.
   Registros ("eventos") ficam: (1) neste aparelho, (2) no arquivo cifrado do GitHub se D.sync existir, (3) base vinda do Claude em D.eventos. */
(function(){
const TODAY=()=>new Date().toISOString().slice(0,10);
const fmt=d=>d?d.split('-').reverse().join('/'):'';
const sDt=e=>e.data||e.d||'';
const days=(a,b)=>Math.round((new Date(b)-new Date(a))/864e5);
const NOME={lorenzo:'Lorenzo Dreis',thiago:'Thiago',levy:'Levy',cesar:'Cesar'};
const TIPOS={presenca:'Presença (comentário/curtida)',contato:'Contato enviado',resposta:'Resposta da casa',show:'Show marcado',posshow:'Pós-show',nota:'Nota'};
const CANAIS=['WhatsApp','E-mail','Instagram DM','Instagram comentário','Telefone','Pessoalmente'];
let EV=[],SH=null,syncState='local';

/* ---------- armazenamento ---------- */
const b64e=u=>btoa(String.fromCharCode(...new Uint8Array(u)));
async function key(){const s=JSON.parse(sessionStorage.getItem('lbb-k')||'null');return crypto.subtle.importKey('raw',b64(s[1]),'AES-GCM',false,['encrypt','decrypt'])}
async function enc(obj){const iv=crypto.getRandomValues(new Uint8Array(12));const d=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(JSON.stringify(obj)));return{iv:b64e(iv),data:b64e(d)}}
async function dec(o){const p=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(o.iv)},await key(),b64(o.data));return JSON.parse(new TextDecoder().decode(p))}
const merge=(...ls)=>{const m=new Map();ls.flat().forEach(e=>{if(e&&e.id&&(!m.has(e.id)||(e.v||0)>=(m.get(e.id).v||0)))m.set(e.id,e)});return[...m.values()].sort((a,b)=>(a.d+a.id).localeCompare(b.d+b.id))};
const local=()=>{try{return JSON.parse(localStorage.getItem('lbb-ev')||'[]')}catch(e){return[]}};
const gh=p=>`https://api.github.com/repos/${D.sync.repo}/contents/${D.sync.path||'eventos.enc.json'}`;
async function pull(){
 if(!D.sync||!D.sync.token){syncState='local';return[]}
 try{const r=await fetch(gh(),{headers:{Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'},cache:'no-store'});
  if(r.status===404){SH=null;syncState='ok';return[]}
  const j=await r.json();SH=j.sha;syncState='ok';return await dec(JSON.parse(decodeURIComponent(escape(atob(j.content.replace(/\n/g,''))))))}
 catch(e){syncState='erro';return[]}}
async function push(tries=3){
 localStorage.setItem('lbb-ev',JSON.stringify(EV));
 if(!D.sync||!D.sync.token){syncState='local';badge();return}
 const body=JSON.stringify({message:'painel: '+user+' '+new Date().toISOString(),content:btoa(unescape(encodeURIComponent(JSON.stringify(await enc(EV))))),sha:SH||undefined});
 const r=await fetch(gh(),{method:'PUT',headers:{Authorization:'Bearer '+D.sync.token,Accept:'application/vnd.github+json'},body});
 if(r.ok){SH=(await r.json()).content.sha;syncState='ok'}
 else if((r.status===409||r.status===422)&&tries>0){EV=merge(EV,await pull());return push(tries-1)}
 else syncState='erro';
 badge()}
async function load(){const R=await pull(),ids=new Set([...R,...(D.eventos||[])].map(e=>e.id));EV=merge(D.eventos||[],local(),R);applyStatus();badge();
 if(syncState==='ok'&&local().some(e=>!ids.has(e.id)))push()} /* registros feitos antes da sincronização sobem sozinhos */
async function add(e){e.id=e.id||(Date.now().toString(36)+Math.random().toString(36).slice(2,6));e.quem=e.quem||user;e.v=Date.now();EV=merge(EV,[e]);applyStatus();await push();rerender()}
function applyStatus(){const last={};EV.filter(e=>e.t==='status').forEach(e=>last[e.casa]=e.val);casas.forEach(c=>{if(last[c.id])c.st=last[c.id]})}
function badge(){let b=$('#sync');if(!b){b=document.createElement('span');b.id='sync';$('.who').prepend(b)}
 b.textContent=syncState==='ok'?'● sincronizado':syncState==='erro'?'● erro ao sincronizar':'● só neste aparelho';b.className='sync '+syncState;
 b.title=syncState==='local'?'Registros ficam neste aparelho até a sincronização ser ligada. Use “Anotar” para mandar ao Claude.':''}
const anotOf=id=>evOf(id).filter(e=>e.t==='anot').sort((a,b)=>(a.v||0)-(b.v||0)).pop();
const evOf=id=>EV.filter(e=>String(e.casa)===String(id)&&e.t!=='status');

/* ---------- situação de contato ---------- */
function sit(c){const l=evOf(c.id);if(!l.length)return null;
 const lc=[...l].reverse().find(e=>e.t==='contato'),lr=[...l].reverse().find(e=>e.t==='resposta'),pres=l.filter(e=>e.t==='presenca').length;
 if(l.some(e=>e.t==='show'))return{k:'show',txt:'show marcado'};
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
function msgDlg(c){const t=msg(c),p=phone(c),m=mail(c);
 dlg(`Mensagem pronta · ${esc(c.nome)}`,`<textarea id="mtx" rows="11">${esc(t)}</textarea>
 <div class="acts">${p?`<a class="btn" id="mwa" target="_blank" rel="noopener" href="#">Abrir no WhatsApp</a>`:''}${m?`<a class="btn" id="mml" href="#">Abrir e-mail</a>`:''}<button class="btn ghost" id="mcp" type="button">Copiar (para DM)</button></div>
 <p class="hint">Depois de enviar, marque abaixo para entrar no histórico.</p>
 <div class="acts"><select id="mcn">${CANAIS.map(x=>`<option${x===(p?'WhatsApp':m?'E-mail':'Instagram DM')?' selected':''}>${x}</option>`).join('')}</select><button class="btn" id="msent" type="button">Enviei</button></div>`);
 const T=()=>$('#mtx').value;
 if(p)$('#mwa').onclick=e=>{e.currentTarget.href='https://wa.me/'+p+'?text='+encodeURIComponent(T())};
 if(m)$('#mml').onclick=e=>{e.currentTarget.href='mailto:'+m+'?subject='+encodeURIComponent('Lorenzo Blues Band · proposta de show')+'&body='+encodeURIComponent(T())};
 $('#mcp').onclick=()=>navigator.clipboard.writeText(T()).then(()=>$('#mcp').textContent='Copiado');
 $('#msent').onclick=async()=>{const d=new Date(Date.now()+7*864e5).toISOString().slice(0,10);await add({t:'contato',casa:c.id,d:TODAY(),canal:$('#mcn').value,txt:T(),prox:d});closeDlg()}}

/* ---------- registro (contato, resposta, presença, show, pós-show) ---------- */
function regDlg(c,tipo){dlg(`Registrar · ${esc(c.nome)}`,`<label>Tipo<select id="rt">${Object.entries(TIPOS).map(([k,v])=>`<option value="${k}"${k===tipo?' selected':''}>${v}</option>`).join('')}</select></label>
 <label>Data<input type="date" id="rd" value="${TODAY()}"></label>
 <label>Canal<select id="rc"><option></option>${CANAIS.map(x=>`<option>${x}</option>`).join('')}</select></label>
 <label>O que aconteceu<textarea id="rx" rows="4" placeholder="Ex.: pediram vídeo e repertório; chamar o Daniel na quinta"></textarea></label>
 <label>Próximo follow-up<input type="date" id="rp"></label>
 <div id="rshow" hidden><label>Data do show<input type="date" id="sd"></label><label>Cachê total (R$)<input id="sc" inputmode="numeric"></label><label>Formação<select id="sf"><option>Quarteto</option><option>Trio</option><option>Duo</option></select></label><label>Situação<select id="ss"><option>Confirmado</option><option>Negociando</option></select></label></div>
 <div id="rpos" hidden><label>Público (aprox.)<input id="pp" inputmode="numeric"></label><label>Consumo / couvert<input id="pc"></label><label>Responsável na casa (nome e contato)<input id="pr"></label><label>Vale voltar?<select id="pv"><option>Sim</option><option>Talvez</option><option>Não</option></select></label></div>
 <div class="acts"><button class="btn" id="rok" type="button">Salvar</button></div>`);
 const tg=()=>{const sh=$('#rt').value==='show';$('#rshow').hidden=!sh;$('#rpos').hidden=$('#rt').value!=='posshow';['#rd','#rc','#rp'].forEach(s=>$(s).closest('label').hidden=sh)};$('#rt').onchange=tg;tg();
 $('#rok').onclick=async()=>{const t=$('#rt').value,e={t,casa:c.id,d:$('#rd').value||TODAY(),canal:$('#rc').value,txt:$('#rx').value.trim(),prox:$('#rp').value};
  if(t==='show'){if(!$('#sd').value){alert('Preencha a data do show.');return}e.d=TODAY();Object.assign(e,{data:$('#sd').value,cache:$('#sc').value,form:$('#sf').value,sit:$('#ss').value})}
  if(t==='posshow')Object.assign(e,{pub:$('#pp').value,cons:$('#pc').value,resp:$('#pr').value,volta:$('#pv').value});
  await add(e);closeDlg()}}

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
 return _ficha(c)+`<div class="xbox"><div class="acts"><button class="btn" data-msg="${c.id}" type="button">Mensagem pronta</button><button class="btn ghost" data-reg="${c.id}" type="button">Registrar</button><button class="btn ghost" data-trip="${c.id}" type="button">Montar viagem</button><button class="btn ghost" data-anot="${c.id}" type="button">Anotações</button></div>
 ${an?`<div class="anot"><h4>Anotações do contato</h4><div>${esc(an.txt).replace(/\n/g,'<br>')}</div><p class="meta">atualizado ${fmt(an.d)} · ${esc(NOME[an.quem]||an.quem||'')}</p></div>`:''}
 ${s?`<p class="sit ${s.k}">${esc(s.txt)}</p>`:''}<h4>Histórico</h4>${l.length?`<ol class="tl">${l.map(e=>`<li><b>${fmt(e.d)}</b> · ${esc(TIPOS[e.t]||e.t)}${e.canal?' · '+esc(e.canal):''} · ${esc(NOME[e.quem]||e.quem||'')}${e.txt?`<div>${esc(e.txt).slice(0,1200).replace(/\n/g,'<br>')}</div>`:''}${e.t==='show'?`<div>Show ${fmt(sDt(e))} · ${esc(e.form||'')} · R$ ${esc(e.cache||'?')} · ${esc(e.sit||'')}</div>`:''}${e.t==='posshow'?`<div>Público ${esc(e.pub||'?')} · ${esc(e.cons||'')} · ${esc(e.resp||'')} · voltar: ${esc(e.volta||'')}</div>`:''}${e.prox?`<div class="meta">próximo follow-up: ${fmt(e.prox)}</div>`:''}</li>`).join('')}</ol>`:'<p class="meta">Nenhum registro ainda.</p>'}</div>`};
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
 const prox=EV.filter(e=>e.t==='show'&&sDt(e)>=TODAY()).sort((a,b)=>sDt(a).localeCompare(sDt(b))).slice(0,5);
 const pres=g('pres').map(x=>x.c);const novos=casas.filter(c=>!sit(c)&&c.prio==='1'&&c.st==='A fazer'&&(phone(c)||mail(c))).slice(0,8);
 $('#v-hoje').innerHTML=`<div class="cols">
 <div><h3>Follow-up para hoje</h3>${g('fu').length?`<ul class="tl">${g('fu').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nada pendente.</p>'}</div>
 <div><h3>Responderam</h3>${g('resp').length?`<ul class="tl">${g('resp').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nenhuma resposta registrada.</p>'}</div>
 <div><h3>Aguardando resposta</h3>${g('wait').length?`<ul class="tl">${g('wait').map(x=>row(x.c,x.s.txt)).join('')}</ul>`:'<p class="meta">Nenhum contato em aberto.</p>'}</div>
 <div><h3>Já com presença, prontas para o contato</h3>${pres.length?`<ul class="tl">${pres.map(c=>row(c,sit(c).txt)).join('')}</ul>`:'<p class="meta">Nenhuma ainda.</p>'}</div>
 <div><h3>Sugestão: próximas a contatar</h3><p class="meta">Prioridade 1, sem registro e com WhatsApp ou e-mail.</p><ul class="tl">${novos.map(c=>row(c,phone(c)?'WhatsApp':'e-mail')).join('')}</ul></div>
 <div><h3>Próximos shows</h3>${prox.length?`<ul class="tl">${prox.map(e=>{const c=casas.find(x=>String(x.id)===String(e.casa));return`<li><b>${fmt(sDt(e))}</b> · ${esc(c?c.nome:'')} · ${esc(e.form||'')} · ${esc(e.sit||'')}</li>`}).join('')}</ul>`:'<p class="meta">Nenhum show registrado.</p>'}</div></div>`}
/* ---------- aba Contatos: funil de casas em conversa ---------- */
let ctF='todas',ctQ='';
const ETAPA={fu:'Follow-up vencido',resp:'Respondeu',wait:'Aguardando',show:'Show marcado',pres:'Presença',nota:'Só anotação'};
function drawContatos(){const L=casas.filter(c=>evOf(c.id).length).map(c=>{const l=evOf(c.id),r=l.filter(e=>e.t!=='anot'),an=anotOf(c.id),s=sit(c)||{k:'nota',txt:'anotação'};
  const last=r[r.length-1],px=[...r].reverse().find(e=>e.prox);return{c,s,an,last,prox:px?px.prox:''}});
 const cnt=k=>L.filter(x=>x.s.k===k).length;
 let V=L.filter(x=>ctF==='todas'||x.s.k===ctF).filter(x=>!ctQ||(x.c.nome+' '+x.c.bairro+' '+(x.an?x.an.txt:'')+' '+(x.c.contato||'')).toLowerCase().includes(ctQ));
 V.sort((a,b)=>(a.prox||'9999').localeCompare(b.prox||'9999'));
 const sem=casas.filter(c=>!evOf(c.id).length).sort((a,b)=>a.nome.localeCompare(b.nome));
 $('#v-contatos').innerHTML=`<div class="acts ctbar">${[['todas','Todas',L.length],...Object.keys(ETAPA).map(k=>[k,ETAPA[k],cnt(k)]).filter(x=>x[2])].map(([k,t,n])=>`<button type="button" class="btn sm ${ctF===k?'':'ghost'}" data-ctf="${k}">${t} (${n})</button>`).join('')}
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
const VADM=()=>user==='lorenzo',LBB='Lorenzo Blues Band';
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
 EV.filter(e=>e.t==='video'||e.t==='vgrupo').sort((a,b)=>(a.v||0)-(b.v||0)).forEach(e=>{
  if(e.t==='vgrupo'){const s=POOL(V,e.k).find(x=>x.data===e.data&&x.casa===e.sc);if(s){if(e.nd)s.data=e.nd;if(e.nc)s.casa=e.nc;if(e.nb&&e.k==='arq')s.banda=e.nb;if(e.nn!=null)s.nota=e.nn;if(e.nm)s.mus=e.nm;if(e.no!=null)s.mus_outros=e.no}return}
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
const vcard=v=>`<div class="vid"><button type="button" class="vthumb" data-yt="${esc(v.id)}" aria-label="Tocar ${esc(v.t)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy"><span class="play">▶</span>${v.dur?`<span class="dur">${esc(v.dur)}</span>`:''}</button><div class="vt">${esc(v.t)} <a href="https://youtu.be/${esc(v.id)}" target="_blank" rel="noopener" class="meta">YouTube ↗</a>${v.c?`<div class="meta">canal: ${esc(v.c)}</div>`:''}</div>${vdEd?`<div class="acts vadm"><button type="button" class="btn ghost sm" data-ved="${esc(v.id)}">Editar</button><button type="button" class="btn ghost sm" data-vdel="${esc(v.id)}">Excluir</button></div>`:''}</div>`;
const fly=s=>s.flyer?`<button type="button" class="vfly" data-fly="${esc(s.flyer)}" data-flt="${esc(fmtA(s.data)+' · '+s.casa)}" aria-label="Ver flyer"><img src="${esc(s.flyer)}" alt="Flyer" loading="lazy"></button>`:'';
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
 <label>Nota (participações, observações)<textarea id="gn" rows="3">${esc(s.nota||'')}</textarea></label>
 <p class="meta" id="gmsg"></p><div class="acts"><button class="btn" id="gok" type="button">Salvar</button></div>`);
 $('#gok').onclick=async()=>{const nd=$('#gd').value.trim(),nc=$('#gc').value.trim();if(!/^\d{4}-(\d\d|xx|yy|zz)(-(\d\d|xx))?$/.test(nd)||!nc){$('#gmsg').textContent='Confira a data (AAAA-MM-DD) e o nome.';return}
  const e={t:'vgrupo',k,casa:'-',d:TODAY(),data:s.data,sc:s.casa,nd,nc,nn:$('#gn').value.trim(),nm:[...document.querySelectorAll('.gmus input:checked')].map(i=>i.value),no:''};
  {const chk=new Set(e.nm),unchk=new Set([...document.querySelectorAll('.gmus input:not(:checked)')].map(i=>i.value));e.no=$('#go').value.split(',').map(x=>x.trim()).filter(x=>cleanN(x)&&!unchk.has(keyN(x))).join(', ')}if(k==='arq')e.nb=$('#gb').value;closeDlg();await add(e);drawVideos()}}
function vfBar(V){const G=[...V.shows,...V.arquivo,...V.sessoes],cnt={};G.forEach(s=>{const l=locOf(s.casa);cnt[l]=(cnt[l]||0)+1});
 const locs=Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a]||a.localeCompare(b)),ys=[...new Set(G.map(s=>(s.data||'').slice(0,4)).filter(Boolean))].sort();
 const n=G.filter(okG).length,on=vfOn(),opt=(sel)=>'<option value="">—</option>'+ys.map(y=>`<option${sel===y?' selected':''}>${y}</option>`).join('');
 return`<details class="vfil" id="vfil"${VF.open||on?' open':''}><summary>Filtros${on?` · ${n} de ${G.length} shows e sessões`:''}</summary>
 <div class="vfr"><b>Período</b> de <select id="vfde">${opt(VF.de)}</select> até <select id="vfate">${opt(VF.ate)}</select></div>
 <div class="vfr"><b>Integrantes</b> <span class="meta">(shows em que todos os marcados tocaram; só conta show com formação preenchida)</span><div class="vfc">${membros(V).map(([k,t])=>`<label><input type="checkbox" data-vfm value="${esc(k)}"${VF.mus.has(k)?' checked':''}> ${esc(t)}</label>`).join('')}</div></div>
 <div class="vfr"><b>Local</b><div class="vfc">${locs.map(l=>`<label><input type="checkbox" data-vfl value="${esc(l)}"${VF.loc.has(l)?' checked':''}> ${esc(l)} <small class="meta">(${cnt[l]})</small></label>`).join('')}</div></div>
 ${on?'<button type="button" class="btn ghost sm" id="vfclr">Limpar filtros</button>':''}</details>`}
function drawVideos(){const V=vids(),sh=V.shows;if(!VADM())vdEd=false;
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
 const mine=EV.filter(e=>e.t==='video'||e.t==='vgrupo').length;
 const adm=VADM()?`<div class="acts"><button type="button" class="btn sm" id="vadd">+ Cadastrar vídeo</button><button type="button" class="btn sm ${vdEd?'':'ghost'}" id="vedt">${vdEd?'Concluir edição':'Editar / excluir'}</button>${V.lixo.length?`<button type="button" class="btn sm ${vdF==='lixo'?'':'ghost'}" data-vdf="lixo">Excluídos (${V.lixo.length})</button>`:''}${mine&&syncState!=='ok'?`<button type="button" class="btn ghost sm" id="vexp">Copiar alterações para o Claude</button>`:''}</div>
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
 const ex=$('#vexp');if(ex)ex.onclick=()=>{const t='Alterações de vídeos do painel (aplicar no videos.json):\n'+JSON.stringify(EV.filter(e=>e.t==='video'||e.t==='vgrupo').map(({id,quem,v,...r})=>({...r,quem})));navigator.clipboard.writeText(t).then(()=>ex.textContent='Copiado: cole no chat com o Claude',()=>{ex.textContent='Não consegui copiar'})}}
const MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'],MESF=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function mesOf(t){t=(t||'').toLowerCase();for(let i=0;i<12;i++)if(new RegExp('\\b('+MESF[i]+'|'+MES[i]+')\\b').test(t))return i;const m=t.match(/\b\d{1,2}\/(\d{1,2})\b/);return m&&+m[1]>=1&&+m[1]<=12?+m[1]-1:-1}
function showDlg(){dlg('Marcar show',`<label>Casa<input id="mcasa" list="mcl" placeholder="comece a digitar o nome"><datalist id="mcl">${casas.map(c=>`<option value="${esc(c.nome)}">`).join('')}</datalist></label>
 <label>Data do show<input type="date" id="msd"></label><label>Cachê total (R$)<input id="msc" inputmode="numeric"></label>
 <label>Formação<select id="msf"><option>Quarteto</option><option>Trio</option><option>Duo</option></select></label><label>Situação<select id="mss"><option>Confirmado</option><option>Negociando</option></select></label>
 <label>Observação<input id="mtx" placeholder="ex.: 2 sets, começa 21h"></label><p class="meta" id="mmsg"></p><div class="acts"><button class="btn" id="mok" type="button">Salvar</button></div>`);
 $('#mok').onclick=async()=>{const c=casas.find(x=>x.nome===$('#mcasa').value.trim());if(!c){$('#mmsg').textContent='Escolha uma casa da lista (se não estiver lá, cadastre a casa antes).';return}
  if(!$('#msd').value){$('#mmsg').textContent='Preencha a data do show.';return}
  await add({t:'show',casa:c.id,d:TODAY(),canal:'',txt:$('#mtx').value.trim(),prox:'',data:$('#msd').value,cache:$('#msc').value,form:$('#msf').value,sit:$('#mss').value});closeDlg();if($('#v-agenda').classList.contains('on'))drawAgenda()}}
function drawAgenda(){const shows=EV.filter(e=>e.t==='show').sort((a,b)=>sDt(a).localeCompare(sDt(b)));const ind=EV.filter(e=>e.t==='indisp'&&e.data>=TODAY()).sort((a,b)=>a.data.localeCompare(b.data));
 const pr=Array.from({length:12},()=>[]);(D.festivais||[]).forEach(f=>{const m=mesOf(f['Janela 2027 (estimada?)'])>=0?mesOf(f['Janela 2027 (estimada?)']):mesOf(f['Última edição']);if(m>=0)pr[m].push(['Festival',f.Nome,f['Cidade/UF'],f.Prioridade])});
 (D.editais||[]).forEach(x=>{const v=Object.values(x).join(' ');const m=mesOf(v);if(m>=0)pr[m].push(['Edital',x[Object.keys(x)[0]],'',''])});
 const li=e=>{const c=casas.find(x=>String(x.id)===String(e.casa));return`<li><b>${fmt(sDt(e))}</b> · ${esc(c?c.nome:'')} · ${esc(e.form||'')} · R$ ${esc(e.cache||'?')} · ${esc(e.sit||'')}${e.txt?`<div class="meta">${esc(e.txt)}</div>`:''}</li>`},prox=shows.filter(e=>sDt(e)>=TODAY()),pass=shows.filter(e=>sDt(e)<TODAY()).reverse();
 $('#v-agenda').innerHTML=`<div class="cols"><div><h3>Próximos shows</h3><div class="acts"><button class="btn sm" id="mshow" type="button">+ Marcar show</button></div>${prox.length?`<ul class="tl">${prox.map(li).join('')}</ul>`:'<p class="meta">Nenhum show marcado.</p>'}${pass.length?`<details><summary class="meta">Já realizados (${pass.length})</summary><ul class="tl">${pass.map(li).join('')}</ul></details>`:''}</div>
 <div><h3>Quem não pode</h3><div class="acts"><input type="date" id="idt"><select id="iq">${Object.keys(NOME).map(u=>`<option value="${u}"${u===user?' selected':''}>${NOME[u]}</option>`).join('')}</select><input id="inote" placeholder="motivo (opcional)"><button class="btn" id="iok" type="button">Adicionar</button></div>
 ${ind.length?`<ul class="tl">${ind.map(e=>`<li><b>${fmt(e.data)}</b> · ${esc(NOME[e.quem]||e.quem)}${e.txt?' · '+esc(e.txt):''}${shows.some(s=>sDt(s)===e.data)?' <span class="sit fu">conflita com show</span>':''}</li>`).join('')}</ul>`:'<p class="meta">Ninguém marcou indisponibilidade.</p>'}</div>
 <div class="wide"><h3>Prazos e janelas de 2027</h3><p class="meta">Mês estimado pela janela 2027 ou pela última edição. Confirme sempre na fonte.</p>
 <div class="months">${pr.map((l,i)=>l.length?`<div><h4>${MESF[i]}</h4><ul>${l.map(x=>`<li><span class="tag">${x[0]}</span> ${esc(x[1]||'')}${x[2]?` <span class="meta">${esc(x[2])}</span>`:''}</li>`).join('')}</ul></div>`:'').join('')}</div></div></div>`;
 $('#mshow').onclick=showDlg;
 $('#iok').onclick=()=>{if(!$('#idt').value)return;add({t:'indisp',casa:'-',d:TODAY(),data:$('#idt').value,quem:$('#iq').value,txt:$('#inote').value})}}
function drawNum(){const reg=c=>c.r;const C=casas.filter(c=>evOf(c.id).some(e=>e.t==='contato')),R=casas.filter(c=>evOf(c.id).some(e=>e.t==='resposta')),SH=EV.filter(e=>e.t==='show');
 const cash=SH.map(e=>+String(e.cache||'').replace(/\D/g,'')).filter(Boolean);const by={};
 casas.forEach(c=>{const k=reg(c);by[k]=by[k]||[0,0,0,0];by[k][0]++;if(C.includes(c))by[k][1]++;if(R.includes(c))by[k][2]++;if(evOf(c.id).some(e=>e.t==='show'))by[k][3]++});
 const ch={};EV.filter(e=>e.t==='contato').forEach(e=>{ch[e.canal||'?']=ch[e.canal||'?']||[0,0];ch[e.canal||'?'][0]++;if(EV.some(r=>r.t==='resposta'&&String(r.casa)===String(e.casa)&&r.d>=e.d))ch[e.canal||'?'][1]++});
 const pc=(a,b)=>b?Math.round(a/b*100)+'%':'–';
 $('#v-numeros').innerHTML=`<div class="kpis">${[[C.length,'casas contatadas'],[R.length,'responderam ('+pc(R.length,C.length)+')'],[SH.length,'shows marcados'],[cash.length?'R$ '+Math.round(cash.reduce((a,b)=>a+b,0)/cash.length):'–','cachê médio'],[EV.filter(e=>e.t==='presenca').length,'ações de presença']].map(([n,l])=>`<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>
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
const _start=start;
start=function(){loadF();_start();botaoLimpar();['casas','fest','edit','como'].forEach(syncFilters);render();material();badge();load().then(()=>{kpis();rerender()});setInterval(async()=>{if(D.sync&&D.sync.token&&!document.hidden){EV=merge(EV,await pull());applyStatus();badge()}},120000)};
const h=location.hash.slice(1);if(['hoje','contatos','agenda','numeros','videos'].includes(h))setTimeout(()=>{if($('#app').style.display==='block')show(h)},800);
})();
