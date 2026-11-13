const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const KEY="eduswatt.v1",PAGES={accueil:"Accueil",resoudre:"Résoudre",services:"Services",whatsapp:"WhatsApp",admin:"Administration",historique:"Historique",parametres:"Réglages"};
const DEF={name:"",assistant:"EduSwatt AI",level:"steps",theme:"auto",perms:{history:true,links:true,confirm:true},
services:[{n:"Gmail",i:"✉️",d:"Messagerie",u:""},{n:"Google Agenda",i:"📅",d:"Rendez-vous et rappels",u:""},{n:"Facebook",i:"📘",d:"Pages et ressources",u:""},{n:"EduSwatt",i:"🎓",d:"Outils pédagogiques",u:""}],history:[]};
const QUICK=[["📚","Études et sciences","Maths, statistiques, langues","Mathématiques","Explique-moi étape par étape comment résoudre : "],["💻","Informatique","Code, erreurs, dépannage","Informatique et programmation","J’ai cette erreur dans mon code, aide-moi à la comprendre et la corriger :\n"],["📝","Rédaction","Documents, synthèse, correction","Rédaction et documents","Corrige et améliore ce texte :\n"],["📊","Vie professionnelle","Analyse, gestion, organisation","Économie et gestion","Aide-moi à analyser cette situation : "]];
const LEVELS={steps:"Explique de façon détaillée, étape par étape, avec un vocabulaire accessible.",short:"Réponds de façon concise : l’essentiel, sans détour.",check:"Donne la méthode, la solution, puis une vérification du résultat.",debug:"Pose un diagnostic, identifie la cause probable, propose des corrections concrètes."};
let isAdmin=false,ME="EDU-INVITÉ",DB=null,waPub=[],waAdm=[],waEdit=null;
let S,conv=[],convId=null,pending=[],busy=false,ctl=null,svcEdit=null;
try{S=Object.assign({},DEF,JSON.parse(localStorage.getItem(KEY)||"{}"));S.perms=Object.assign({},DEF.perms,S.perms)}catch(e){S=structuredClone(DEF)}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
function toast(m){const t=$("#toast");t.textContent=m;t.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>t.classList.remove("show"),3200)}
function md(t){return t.split("```").map((p,i)=>{
 if(i%2){const n=p.indexOf("\n");return "<pre><code>"+esc(p.slice(n+1).replace(/\n$/,""))+"</code></pre>"}
 const out=[];let list=null;
 esc(p).replace(/`([^`]+)`/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").split("\n").forEach(l=>{
  let m=l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
  if(m){const tag=/^\s*\d/.test(l)?"ol":"ul";if(list!==tag){if(list)out.push("</"+list+">");out.push("<"+tag+">");list=tag}out.push("<li>"+m[1]+"</li>");return}
  if(list){out.push("</"+list+">");list=null}
  if(m=l.match(/^#{1,4}\s+(.*)/))out.push("<h4>"+m[1]+"</h4>");else if(l.trim())out.push("<p>"+l+"</p>");
 });
 if(list)out.push("</"+list+">");return out.join("")}).join("")}

/* Navigation */
function show(id){if(!PAGES[id]||(id==="admin"&&!isAdmin))id="accueil";$$(".page").forEach(p=>p.classList.toggle("active",p.id==="page-"+id));$$(".nav button").forEach(b=>{const a=b.dataset.page===id;b.classList.toggle("active",a);a?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current")});$("#crumb").textContent="Espace de travail / "+PAGES[id];({accueil:renderHome,historique:renderHist,services:renderSvc,resoudre:renderChat,whatsapp:renderWa,admin:renderAdmin})[id]?.();window.scrollTo(0,0)}
$$(".nav button").forEach(b=>b.onclick=()=>{location.hash=b.dataset.page});
addEventListener("hashchange",()=>show(location.hash.slice(1)));

/* Thème et profil */
function applyTheme(){const r=document.documentElement;S.theme==="auto"?r.removeAttribute("data-theme"):r.dataset.theme=S.theme;$("#brandName").textContent=S.assistant||"EduSwatt AI";$("#avatar").textContent=(S.name||"U").slice(0,2).toUpperCase();$("#level").value=S.level}

/* Accueil */
function renderHome(){
 $("#hello").textContent="Bonjour"+(S.name?", "+S.name:"")+" 👋";
 $("#quick").innerHTML=QUICK.map((q,i)=>`<button class="quick" data-q="${i}"><i>${q[0]}</i><b>${q[1]}</b><small>${q[2]}</small></button>`).join("");
 $$(".quick").forEach(b=>b.onclick=()=>{const q=QUICK[b.dataset.q];$("#domain").value=q[3];location.hash="resoudre";$("#input").value=q[4];setTimeout(()=>$("#input").focus(),50)});
 const h=S.history.slice(0,4);
 $("#recent").innerHTML=h.length?h.map(x=>`<div class="row"><div><b>${esc(x.title)}</b><small>${esc(x.domain)} · ${x.date}</small></div><button class="link" data-open="${x.id}">Rouvrir</button></div>`).join(""):'<p class="empty">Aucune conversation pour l’instant. Posez votre première question ci-dessus.</p>';
 $$("[data-open]").forEach(b=>b.onclick=()=>openConv(b.dataset.open));
 const ready=S.services.filter(s=>s.u).length;
 $("#stats").innerHTML=`<div class="row"><div><b>${S.history.length}</b><small>conversation(s) enregistrée(s)</small></div></div><div class="row"><div><b>${ready} / ${S.services.length}</b><small>services avec un lien</small></div></div><div class="row"><div><b>${S.perms.confirm?"Activée":"Désactivée"}</b><small>confirmation avant ouverture de lien</small></div></div>`}
$("#askForm").onsubmit=e=>{e.preventDefault();const v=$("#askInput").value.trim();if(!v)return;$("#askInput").value="";newConv(true);location.hash="resoudre";send(v)};

/* Résolution */
function renderChat(){
 const box=$("#msgs");
 if(!conv.length){box.innerHTML='<div class="sugg"><button>Explique la différence entre variance et écart-type</button><button>Pourquoi mon code Python affiche « IndexError » ?</button><button>Aide-moi à rédiger un courriel de relance poli</button><button>Résous : 2x + 7 = 19, avec vérification</button></div>';
  $$(".sugg button").forEach(b=>b.onclick=()=>send(b.textContent));return}
 box.innerHTML="";conv.forEach(m=>box.appendChild(bubble(m)))}
function bubble(m){const d=document.createElement("div");d.className="msg "+(m.role==="user"?"user":"ai");
 if(m.role==="user"){d.textContent=m.content;if(m.files?.length){const a=document.createElement("div");a.className="att";a.textContent="📎 "+m.files.join(", ");d.appendChild(a)}}
 else{d.innerHTML=md(m.content);if(m.content){const t=document.createElement("div");t.className="tip";t.innerHTML='<button>Copier</button>';t.firstChild.onclick=()=>navigator.clipboard?.writeText(m.content).then(()=>toast("Réponse copiée"),()=>toast("Copie impossible"));d.appendChild(t)}}
 return d}
function newConv(silent){if(busy)ctl?.abort();conv=[];convId=null;pending=[];renderChips();renderChat();if(!silent)$("#input").focus()}
$("#newConv").onclick=()=>newConv();
function renderChips(){$("#chips").innerHTML=pending.map((f,i)=>`<span class="chip">📎 ${esc(f.name)} <button aria-label="Retirer" data-r="${i}">✕</button></span>`).join("");$$("[data-r]").forEach(b=>b.onclick=()=>{pending.splice(b.dataset.r,1);renderChips()})}
$("#attach").onclick=()=>$("#file").click();
$("#file").onchange=e=>{pending.push(...[...e.target.files].filter(f=>f.size<10e6||(toast(f.name+" dépasse 10 Mo"),false)));e.target.value="";renderChips()};
$("#input").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}});
$("#send").onclick=()=>busy?ctl?.abort():send();
let sampleP;const getSample=()=>sampleP||(sampleP=(window.claude?.use?window.claude.use("sample"):Promise.resolve(null)).catch(()=>null));
function system(){return `Tu es ${S.assistant||"EduSwatt AI"}, assistant pédagogique francophone. Domaine : ${$("#domain").value}. ${LEVELS[$("#level").value]} Réponds en français sauf demande contraire. Structure la réponse avec de courts titres ou listes numérotées quand cela aide. Écris les formules en texte lisible (pas de LaTeX). Signale honnêtement tes incertitudes et n’invente jamais de sources.${S.name?" L’utilisateur s’appelle "+S.name+".":""}`}
async function send(preset){
 if(busy)return;const input=$("#input"),text=(typeof preset==="string"?preset:input.value).trim();
 if(!text&&!pending.length){toast("Écrivez une question ou joignez un fichier.");return}
 const s=await getSample();if(!s){toast("Moteur IA indisponible : ouvrez l’application depuis votre compte Claude.");return}
 let content=text,imgs=[],names=[];
 for(const f of pending){names.push(f.name);
  if(f.type.startsWith("image/"))imgs.push(f);
  else if(/\.(txt|csv|md|json)$/i.test(f.name))content+=`\n\n[Fichier ${f.name}]\n`+(await f.text()).slice(0,12000)}
 if(imgs.length){try{const l=await s.limits();if(!l?.images){imgs=[];toast("Les images ne sont pas prises en charge ici : décrivez-les par écrit.")}}catch(e){imgs=[]}}
 conv.push({role:"user",content:content||"Analyse le fichier joint et explique-le.",files:names});
 const view=conv[conv.length-1];if(text)view.content=text+(content!==text?"\n(texte de fichier joint inclus)":"");
 const apiMsgs=conv.map((m,i)=>({role:m.role,content:i===0?system()+"\n\n"+(m===view?content||m.content:m.content):(m===view?content||m.content:m.content)}));
 pending=[];renderChips();input.value="";
 const ai={role:"assistant",content:""};conv.push(ai);renderChat();
 const node=$("#msgs").lastChild;busy=true;ctl=new AbortController();$("#send").textContent="Arrêter";
 try{const o={signal:ctl.signal,cache:false,modelTier:"default",onText:({text})=>{ai.content=text;node.innerHTML=md(text);node.scrollIntoView({block:"end"})}};if(imgs.length)o.images=imgs;
  const r=await s(apiMsgs,o);ai.content=r.text||ai.content;
 }catch(e){if(e?.text)ai.content=e.text;const msg=e?.code==="rate_limited"?"Trop de demandes. Patientez un instant puis réessayez.":e?.code==="not_granted"?"Autorisation refusée : l’assistant ne peut pas répondre.":e?.name==="AbortError"?"":"La réponse a échoué. Vérifiez votre connexion et réessayez.";if(msg)ai.content=(ai.content?ai.content+"\n\n":"")+"⚠️ "+msg}
 finally{busy=false;ctl=null;$("#send").textContent="Envoyer"}
 if(!ai.content)conv.pop();
 renderChat();saveConv()}
function saveConv(){if(!S.perms.history||!conv.length)return;
 const plain=conv.map(m=>({role:m.role,content:m.content,files:m.files}));
 let r=S.history.find(x=>x.id===convId);
 if(!r){convId=String(Date.now());r={id:convId,title:conv[0].content.slice(0,70),domain:$("#domain").value,date:new Date().toLocaleString("fr-FR",{dateStyle:"short",timeStyle:"short"})};S.history.unshift(r);S.history=S.history.slice(0,50)}
 r.msgs=plain;save()}
function openConv(id){const r=S.history.find(x=>x.id===id);if(!r)return;conv=r.msgs.map(m=>({...m}));convId=id;$("#domain").value=r.domain;location.hash="resoudre";renderChat()}

/* Historique */
function renderHist(){const L=$("#histList");
 L.innerHTML=S.history.length?S.history.map(x=>`<div class="row"><div><b>${esc(x.title)}</b><small>${esc(x.domain)} · ${x.date} · ${x.msgs.length} message(s)</small></div><button class="link" data-open="${x.id}">Rouvrir</button><button class="link" data-del="${x.id}" style="color:#c43d3d">Supprimer</button></div>`).join(""):'<p class="empty">Aucune conversation enregistrée. Elles apparaîtront ici après votre première question.</p>';
 $$("#histList [data-open]").forEach(b=>b.onclick=()=>openConv(b.dataset.open));
 $$("[data-del]").forEach(b=>b.onclick=()=>{S.history=S.history.filter(x=>x.id!==b.dataset.del);save();renderHist();toast("Conversation supprimée")})}
$("#clearHist").onclick=()=>{if(!S.history.length)return toast("L’historique est déjà vide.");if(confirm("Effacer toutes les conversations ?")){S.history=[];save();renderHist()}};

/* Services */
function renderSvc(){$("#svcGrid").innerHTML=S.services.map((s,i)=>`<div class="card svc"><span class="s">${s.i||"🌐"}</span><b>${esc(s.n)}</b><small>${esc(s.d||"Lien personnalisé")}</small><span class="tag ${s.u?"":"p"}">${s.u?"Lien enregistré":"Lien à ajouter"}</span><div class="act">${s.u?`<button class="btn" data-go="${i}">Ouvrir</button>`:""}<button class="btn light" data-ed="${i}">${s.u?"Modifier":"Configurer"}</button><button class="btn light" data-rm="${i}" aria-label="Supprimer ${esc(s.n)}">🗑</button></div></div>`).join("");
 $$("[data-go]").forEach(b=>b.onclick=()=>{const s=S.services[b.dataset.go];if(!S.perms.links)return toast("Ouverture de liens désactivée dans les réglages.");if(S.perms.confirm&&!confirm("Ouvrir "+s.u+" dans un nouvel onglet ?"))return;window.open(s.u,"_blank","noopener,noreferrer")});
 $$("[data-ed]").forEach(b=>b.onclick=()=>editSvc(+b.dataset.ed));
 $$("[data-rm]").forEach(b=>b.onclick=()=>{if(confirm("Supprimer ce service ?")){S.services.splice(b.dataset.rm,1);save();renderSvc()}})}
function editSvc(i){svcEdit=i;const s=i==null?{n:"",u:""}:S.services[i];$("#svcTitle").textContent=i==null?"Nouveau service":"Configurer "+s.n;$("#svcName").value=s.n;$("#svcUrl").value=s.u;$("#svcDlg").showModal()}
$("#addSvc").onclick=()=>editSvc(null);
$("#svcForm").addEventListener("submit",e=>{if(e.submitter?.value!=="ok")return;const n=$("#svcName").value.trim(),u=$("#svcUrl").value.trim();
 if(u&&!/^https:\/\//i.test(u)){e.preventDefault();return toast("Le lien doit commencer par https://")}
 if(svcEdit==null)S.services.push({n,i:"🌐",d:"",u});else Object.assign(S.services[svcEdit],{n,u});save();renderSvc();toast("Service enregistré")});

/* Réglages */
function renderSettings(){$("#sName").value=S.name;$("#sAssist").value=S.assistant;$("#sLevel").value=S.level;$("#sTheme").value=S.theme;$$(".sw").forEach(b=>b.setAttribute("aria-checked",S.perms[b.dataset.perm]))}
$("#sName").oninput=e=>{S.name=e.target.value.trim();save();applyTheme()};
$("#sAssist").oninput=e=>{S.assistant=e.target.value.trim();save();applyTheme()};
$("#sLevel").onchange=e=>{S.level=e.target.value;save();applyTheme()};
$("#sTheme").onchange=e=>{S.theme=e.target.value;save();applyTheme()};
$$(".sw").forEach(b=>b.onclick=()=>{const k=b.dataset.perm;S.perms[k]=!S.perms[k];b.setAttribute("aria-checked",S.perms[k]);save()});
$("#export").onclick=async()=>{if(!S.history.length)return toast("Aucune conversation à exporter.");try{const d=await window.claude?.use?.("downloads");if(!d)return toast("Export indisponible dans cette vue.");await d.save({filename:"eduswatt-historique.json",data:JSON.stringify(S.history,null,2)})}catch(e){toast("Export annulé.")}};
$("#wipe").onclick=()=>{if(confirm("Supprimer définitivement réglages, services et historique ?")){try{localStorage.removeItem(KEY)}catch(e){}S=structuredClone(DEF);conv=[];convId=null;applyTheme();renderSettings();toast("Données supprimées.")}};

/* Compte et rôle : statut administrateur fourni par la plateforme (propriétaire), jamais par un champ modifiable */
const WA=/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{10,}$/;
const byOrder=a=>a.sort((x,y)=>(x.order||0)-(y.order||0));
function renderWa(){const L=$("#waList");
 L.innerHTML=waPub.length?waPub.map(g=>`<div class="card svc"><span class="s">🟢</span><b>${esc(g.name)}</b><small>${esc(g.desc||"")}</small><div class="act"><button class="btn" data-join="${esc(g.id)}">Rejoindre le groupe</button></div></div>`).join(""):'<p class="empty">Aucun groupe disponible pour le moment. Revenez bientôt.</p>';
 $$("[data-join]").forEach(b=>b.onclick=()=>{const g=waPub.find(x=>x.id===b.dataset.join);if(g&&WA.test(g.url||""))window.open(g.url,"_blank","noopener,noreferrer");else toast("Lien indisponible.")})}
function renderAdmin(){if(!isAdmin)return;$("#admId").textContent=ME+" · Administrateur principal";
 const L=$("#waAdmin");if(!DB){L.innerHTML='<p class="empty">Base de données indisponible. Ouvrez l’application depuis votre compte.</p>';return}
 L.innerHTML=waAdm.length?waAdm.map((g,i)=>`<div class="row"><div><b>${esc(g.name)}</b><small>${esc(g.desc||"Sans description")} · ${g.active?"Actif":"Désactivé"}</small></div>
  <button class="link" data-mv="${i}|-1" aria-label="Monter" ${i?"":"disabled"}>▲</button><button class="link" data-mv="${i}|1" aria-label="Descendre" ${i<waAdm.length-1?"":"disabled"}>▼</button>
  <button class="sw" role="switch" aria-checked="${!!g.active}" data-act="${esc(g.id)}" aria-label="Activer ${esc(g.name)}"></button>
  <button class="link" data-we="${esc(g.id)}">Modifier</button><button class="link" data-wd="${esc(g.id)}" style="color:#c43d3d">Supprimer</button></div>`).join(""):'<p class="empty">Aucun groupe. Ajoutez le premier lien d’invitation officiel.</p>';
 $$("[data-act]").forEach(b=>b.onclick=()=>{const g=waAdm.find(x=>x.id===b.dataset.act);saveGroup({...g,active:!g.active})});
 $$("[data-we]").forEach(b=>b.onclick=()=>editWa(b.dataset.we));
 $$("[data-wd]").forEach(b=>b.onclick=()=>{if(confirm("Supprimer ce groupe ?"))delGroup(b.dataset.wd)});
 $$("[data-mv]").forEach(b=>b.onclick=()=>{const[i,d]=b.dataset.mv.split("|").map(Number),a=waAdm[i],c=waAdm[i+d];if(!a||!c)return;saveGroup({...a,order:c.order});saveGroup({...c,order:a.order})})}
const fail=e=>toast(e?.code==="not_granted"?"Action réservée à l’administrateur principal.":"Enregistrement impossible. Réessayez.");
async function saveGroup(g){if(!DB)return;try{await DB.collection("wa_admin").doc(g.id).set(g);const p=DB.collection("wa_public").doc(g.id);if(g.active)await p.set({name:g.name,desc:g.desc,url:g.url,order:g.order});else await p.delete()}catch(e){fail(e)}}
async function delGroup(id){if(!DB)return;try{await DB.collection("wa_admin").doc(id).delete();await DB.collection("wa_public").doc(id).delete();toast("Groupe supprimé")}catch(e){fail(e)}}
function editWa(id){waEdit=id;const g=waAdm.find(x=>x.id===id)||{name:"",desc:"",url:""};$("#waTitle").textContent=id?"Modifier le groupe":"Nouveau groupe WhatsApp";$("#waName").value=g.name;$("#waDesc").value=g.desc||"";$("#waUrl").value=g.url;$("#waDlg").showModal()}
$("#addWa").onclick=()=>editWa(null);
$("#waForm").addEventListener("submit",e=>{if(e.submitter?.value!=="ok")return;const url=$("#waUrl").value.trim();
 if(!WA.test(url)){e.preventDefault();return toast("Le lien doit être de la forme https://chat.whatsapp.com/…")}
 const old=waAdm.find(x=>x.id===waEdit),order=old?old.order:Math.max(0,...waAdm.map(x=>x.order||0))+1;
 saveGroup({id:old?old.id:"g"+Date.now(),name:$("#waName").value.trim(),desc:$("#waDesc").value.trim(),url,active:old?old.active:true,order}).then(()=>toast("Groupe enregistré"))});
async function initAccount(){
 try{const U=await window.claude?.use?.("user");
  if(U){isAdmin=await U.isOwner();const id=await U.id();const v=await (U.me?U.me().catch(()=>null):null);ME=v&&v.eduId?v.eduId:isAdmin?"EDU-ADMIN-0001":id?"EDU-"+[...id].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7).toString(36).toUpperCase().padStart(6,"0").slice(-6):ME}}catch(e){}
 $$(".adm").forEach(e=>e.hidden=!isAdmin);$("#acct").textContent=ME+(isAdmin?" · Admin":"");
 try{DB=await window.claude?.use?.("db")}catch(e){DB=null}
 if(DB){const snap=(c,fn)=>DB.collection(c).onSnapshot(q=>{fn(byOrder(q.docs.map(d=>({id:d.id,...d.data()}))))},()=>{});
  snap("wa_public",a=>{waPub=a;renderWa()});if(isAdmin)snap("wa_admin",a=>{waAdm=a;renderAdmin()})}
 const h=location.hash.slice(1);if(isAdmin&&(!h||h==="accueil"))location.hash="admin";else show(h)}
initAccount();

if(window.EduPlatform){$("#logout").hidden=false;$("#logout").onclick=()=>EduPlatform.logout()}

/* Démarrage */
applyTheme();renderSettings();show(location.hash.slice(1));
getSample().then(s=>{const el=$("#status");el.textContent=s?"● Moteur IA actif":"● Moteur IA indisponible";el.classList.toggle("off",!s)});
