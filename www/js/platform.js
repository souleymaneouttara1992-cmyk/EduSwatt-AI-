/* Couche plateforme : relie l’application à votre serveur EduSwatt (APK / hébergement propre).
   Si window.claude existe déjà (exécution dans Claude), cette couche ne fait rien. */
(function(){
 const API=(window.EDUSWATT_API||"").replace(/\/$/,"");
 if(!API||window.claude)return;
 const TK="eduswatt.token";let token=null,me=null,loginP=null;
 try{token=localStorage.getItem(TK)}catch(e){}
 const setToken=t=>{token=t;try{t?localStorage.setItem(TK,t):localStorage.removeItem(TK)}catch(e){}};
 async function api(path,opt={}){
  const headers={"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})};
  let r;try{r=await fetch(API+path,{...opt,headers})}catch(e){if(e.name==="AbortError")throw e;throw Object.assign(new Error("Réseau indisponible"),{code:"unavailable"})}
  let j=null;try{j=await r.json()}catch(e){}
  if(r.status===401&&token){setToken(null);me=null}
  if(!r.ok)throw Object.assign(new Error(j?.error||"Erreur"),{status:r.status,code:r.status===429?"rate_limited":r.status===403?"not_granted":"error"});
  return j}
 function loginDialog(){return new Promise(resolve=>{
  const d=document.createElement("dialog");let mode="login";
  d.innerHTML=`<form id="lf"><h3>Connexion à EduSwatt</h3><div class="f"><label for="lm">Adresse électronique</label><input id="lm" type="email" autocomplete="email" required></div><div class="f"><label for="lp">Mot de passe</label><input id="lp" type="password" autocomplete="current-password" minlength="8" required></div><p id="le" role="alert" style="color:#c43d3d;font-size:13px;margin:0"></p><div class="acts" style="justify-content:space-between"><button class="btn light" type="button" id="lt">Créer un compte</button><button class="btn" id="ls">Se connecter</button></div></form>`;
  d.addEventListener("cancel",e=>e.preventDefault());document.body.appendChild(d);d.showModal();
  const $=s=>d.querySelector(s);
  $("#lt").onclick=()=>{mode=mode==="login"?"register":"login";$("#lt").textContent=mode==="login"?"Créer un compte":"J’ai déjà un compte";$("#ls").textContent=mode==="login"?"Se connecter":"Créer mon compte";$("#lp").autocomplete=mode==="login"?"current-password":"new-password";$("#lp").minLength=mode==="login"?8:10}
  $("#lf").onsubmit=async e=>{e.preventDefault();$("#ls").disabled=true;$("#le").textContent="";
   try{const j=await api("/api/auth/"+mode,{method:"POST",body:JSON.stringify({email:$("#lm").value,password:$("#lp").value})});setToken(j.token);me=j.user;d.close();d.remove();resolve(me)}
   catch(err){$("#le").textContent=err.code==="unavailable"?"Serveur injoignable. Vérifiez votre connexion.":err.message}
   $("#ls").disabled=false}})}
 async function ensureAuth(){
  if(me)return me;
  if(token){try{me=(await api("/api/me")).user;return me}catch(e){if(e.code==="unavailable")throw e}}
  return loginP||(loginP=loginDialog().finally(()=>{loginP=null}))}
 const blobB64=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(",")[1]);r.onerror=rej;r.readAsDataURL(b)});
 async function sample(input,opts={}){
  await ensureAuth();
  const messages=typeof input==="string"?[{role:"user",content:input}]:input;
  const images=await Promise.all((opts.images||[]).map(async b=>({media_type:b.type,data:await blobB64(b)})));
  const j=await api("/api/chat",{method:"POST",signal:opts.signal,body:JSON.stringify({messages,images,tier:opts.modelTier||"default"})});
  opts.onText&&opts.onText({text:j.text,delta:j.text});
  return{text:j.text,truncated:!!j.truncated}}
 sample.limits=async()=>({images:true});
 const MAP={wa_public:"/api/wa",wa_admin:"/api/admin/wa"},subs={},timers={};
 async function pull(c){const j=await api(MAP[c]);const docs=j.items.map(x=>({id:x.id,exists:true,data:()=>x}));(subs[c]||[]).forEach(s=>s.next({docs,size:docs.length,empty:!docs.length}))}
 const refresh=()=>Object.keys(subs).forEach(c=>pull(c).catch(()=>{}));
 const db={collection:c=>({
  onSnapshot(next,err){(subs[c]=subs[c]||[]).push({next});pull(c).catch(e=>err&&err(e));
   if(!timers[c])timers[c]=setInterval(()=>pull(c).catch(()=>{}),20000);return()=>{}},
  doc:id=>({
   async set(data){if(c!=="wa_admin")return;await api("/api/admin/wa/"+encodeURIComponent(id),{method:"PUT",body:JSON.stringify(data)});refresh()},
   async delete(){if(c!=="wa_admin")return;await api("/api/admin/wa/"+encodeURIComponent(id),{method:"DELETE"});refresh()}})})};
 const user={isOwner:async()=>(await ensureAuth()).role==="admin",canEdit:async()=>(await ensureAuth()).role==="admin",
  id:async()=>(await ensureAuth()).eduId,me:async()=>await ensureAuth()};
 const downloads={async save({filename,data}){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));a.download=filename;document.body.appendChild(a);a.click();a.remove()}};
 window.claude={async use(name){
  if(name==="sample"){try{const r=await fetch(API+"/api/health");return r.ok?sample:null}catch(e){return null}}
  if(name==="user"){await ensureAuth();return user}
  if(name==="db"){await ensureAuth();return db}
  if(name==="downloads")return downloads;
  return null}};
 window.EduPlatform={logout(){setToken(null);me=null;location.hash="";location.reload()}};
})();
