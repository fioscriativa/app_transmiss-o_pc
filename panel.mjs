import {salt,keyFor,seal,openBox,codeId,gather,ice} from "./protocol.mjs";
const el = id => document.getElementById(id);
const localToken = location.hostname === "127.0.0.1" ? location.hash.slice(1) : "";
const owner = /^[a-f0-9]{64}$/.test(localToken);
if (owner) history.replaceState(null,"",location.pathname);
const video = el("video");
const canvas = document.createElement("canvas");
canvas.width = 1100; canvas.height = 720;
const painter = canvas.getContext("2d",{alpha:false});
let pc, channel, sessionKey, sid, timer, connectionDeadline, peerSeen = 0;
let remoteLive = false, remoteInput = false, linked = false, authEpoch = 0, forwarding = false;

function hint(text) {el("hint").textContent = text;}
function render(live, input) {
  remoteLive = live;
  remoteInput = input && live;
  el("badge").textContent = !linked ? "Desconectado" : remoteInput ? "Controle permitido" : live ? "Somente imagem" : "Conectado · pausado";
  el("frameState").textContent = live ? "Imagem ao vivo" : "Sem transmissão";
  el("empty").hidden = live;
  video.hidden = !live;
  if (live && video.paused) video.play().catch(()=>{});
  video.classList.toggle("operating",!owner && remoteInput);
  for (const id of ["type","enter","backspace"]) el(id).disabled = !remoteInput;
  for (const id of ["share","permit"]) el(id).disabled = !owner || !linked;
}

async function local(path, method="GET", body) {
  const response = await fetch("/"+path,{method,headers:{"X-Ponte":localToken,"Content-Type":"application/json"},
    body:body === undefined ? undefined : JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(3700)});
  if (!response.ok) throw new Error("O aplicativo local pausou ou fechou.");
  return response;
}

function send(body) {
  if (channel?.readyState === "open" && channel.bufferedAmount < 12000) {
    try {channel.send(JSON.stringify(body));} catch {}
  }
}

function close(reason) {
  clearInterval(timer);
  clearTimeout(connectionDeadline);
  const closingPc = pc;
  const closingChannel = channel;
  channel = pc = sessionKey = sid = undefined;
  linked = forwarding = false;
  authEpoch++;
  if (closingChannel) {closingChannel.onclose = null;closingChannel.close();}
  closingPc?.close();
  video.srcObject = null;
  el("outgoing").hidden = true;
  el("answer").value = el("offer").value = el("password").value = "";
  el("stop").disabled = true;
  el("pair").disabled = el("pair").hidden = false;
  el("incoming").hidden = owner;
  el("pair").textContent = owner ? "Gerar oferta" : "Gerar resposta";
  if (owner) {
    el("incoming").hidden = true;
    painter.fillStyle = "#060b13";
    painter.fillRect(0,0,canvas.width,canvas.height);
    local("pause","POST",{}).catch(()=>{});
  }
  render(false,false);
  hint(reason);
}

let capturing = false;
async function pollHost() {
  if (capturing || !linked || !owner) return;
  capturing = true;
  try {
    const snapshot = authEpoch;
    const response = await local("state");
    const s = await response.json();
    if (snapshot !== authEpoch || !linked) return;
    if (s.live && Date.now()-peerSeen < 4500) {
      const frame = await local("frame");
      const bmp = await createImageBitmap(await frame.blob());
      if (snapshot === authEpoch && linked) {
        painter.drawImage(bmp,0,0);
        render(true,s.control);
      }
      bmp.close();
    } else {
      painter.fillStyle = "#060b13";
      painter.fillRect(0,0,canvas.width,canvas.height);
      render(false,false);
    }
    send({op:"state",live:remoteLive,control:remoteInput});
  } catch {
    authEpoch++;
    painter.fillStyle = "#060b13";
    painter.fillRect(0,0,canvas.width,canvas.height);
    render(false,false);
    send({op:"state",live:false,control:false});
  } finally {
    capturing = false;
  }
}

function attach(dc) {
  channel = dc;
  dc.onopen = () => {
    clearTimeout(connectionDeadline);
    peerSeen = Date.now();
    linked = true;
    render(false,false);
    hint(owner ? "Conectado. Escolha quando transmitir ou permitir controle." : "Conectado. Aguarde autorização no Windows.");
    timer = setInterval(() => {
      if (!linked) return;
      if (Date.now()-peerSeen > 6500) {close("O outro lado parou de responder. Gere novos códigos."); return;}
      if (!owner) send({op:"ping"});
      else void pollHost();
    },330);
  };
  dc.onclose = () => {if (channel === dc) close("O outro lado encerrou a sessão.");};
  dc.onmessage = async event => {
    if (channel !== dc || typeof event.data !== "string" || event.data.length > 1500) return;
    let msg;
    try {msg = JSON.parse(event.data);} catch {return;}
    if (!msg || typeof msg !== "object") return;
    if (owner && msg.op === "ping") {peerSeen=Date.now(); return;}
    if (!owner && msg.op === "state") {peerSeen=Date.now();render(msg.live===true,msg.control===true);return;}
    if (owner && remoteInput && Date.now()-peerSeen < 4500 && !forwarding &&
        ["click","scroll","type","key"].includes(msg.op)) {
      forwarding = true;
      try {await local("input","POST",msg);}
      catch {hint("Comando interrompido. Confira o aplicativo no Windows."); await pollHost();}
      finally {forwarding = false;}
    }
  };
}

function newPeer() {
  pc = new RTCPeerConnection(ice);
  const current = pc;
  el("stop").disabled = false;
  connectionDeadline = setTimeout(() => {
    if (current === pc && !linked) close("Conexão direta não confirmou a tempo. Confira os códigos e a rede.");
  },900000);
  pc.onconnectionstatechange = () => {
    if (current !== pc) return;
    if (pc.connectionState === "failed") close("A rede não permitiu conexão direta. Esta versão não usa retransmissão TURN.");
    if (pc.connectionState === "disconnected" && owner) {
      authEpoch++;
      local("pause","POST",{}).catch(()=>{});
    }
  };
  return current;
}

async function offerOrAnswer() {
  const paste = el("offer").value.trim();
  if (owner && pc) {
    const current = pc;
    const answer = await openBox(sessionKey,sid,paste,"answer");
    if (pc !== current) return;
    await current.setRemoteDescription(answer);
    el("pair").disabled = true;
    el("incoming").hidden = el("outgoing").hidden = true;
    el("offer").value = el("answer").value = "";
    sessionKey = undefined;
    hint("Negociando conexão direta…");
    return;
  }
  if (pc) throw new Error("Encerre a sessão antes de gerar outro código.");
  const password = el("password").value;
  el("password").value = "";
  sid = owner ? salt() : codeId(paste);
  sessionKey = await keyFor(password,sid);
  const current = newPeer();
  hint("Preparando conexão…");
  if (owner) {
    const stream = canvas.captureStream(5);
    current.addTrack(stream.getVideoTracks()[0],stream);
    attach(current.createDataChannel("controle-v1",{ordered:true}));
    await current.setLocalDescription(await current.createOffer());
    await gather(current);
    if (current !== pc) return;
    el("answer").value = await seal(sessionKey,sid,current.localDescription);
    el("outgoing").hidden = el("incoming").hidden = false;
    el("pair").textContent = "Conectar com a resposta";
    hint("Envie a oferta à pessoa autorizada. Cole a resposta recebida.");
  } else {
    current.ontrack = e => {video.srcObject = e.streams[0];video.play().catch(()=>{});};
    current.ondatachannel = e => attach(e.channel);
    const offer = await openBox(sessionKey,sid,paste,"offer");
    await current.setRemoteDescription(offer);
    await current.setLocalDescription(await current.createAnswer());
    await gather(current);
    if (current !== pc) return;
    el("answer").value = await seal(sessionKey,sid,current.localDescription);
    el("outgoing").hidden = false;
    el("incoming").hidden = true;
    el("offer").value = "";
    el("pair").hidden = true;
    sessionKey = undefined;
    hint("Copie a resposta e devolva para quem está no Windows.");
  }
}

el("pair").onclick = async () => {
  const enteringAnswer = owner && !!pc;
  el("pair").disabled = true;
  try {await offerOrAnswer();}
  catch (error) {
    if (enteringAnswer) hint(error.message);
    else close(error.message);
  } finally {
    if (!linked && !el("incoming").hidden || owner && !pc) el("pair").disabled = false;
  }
};
el("copy").onclick = async () => {
  el("answer").select();
  try {await navigator.clipboard.writeText(el("answer").value);hint("Código copiado.");}
  catch {hint("Código selecionado. Pressione Ctrl+C para copiar.");}
};
el("stop").onclick = () => {close("Sessão encerrada.");el("pair").hidden=false;el("incoming").hidden=owner;};
window.addEventListener("pagehide",()=>close("Sessão encerrada."));
el("type").onclick = () => {if(remoteInput && el("typing").value) {send({op:"type",text:el("typing").value});el("typing").value="";}};
el("enter").onclick = () => {if(remoteInput) send({op:"key",key:"Enter"});};
el("backspace").onclick = () => {if(remoteInput) send({op:"key",key:"Backspace"});};

function point(e) {
  const r = video.getBoundingClientRect();
  if (!video.videoWidth || !video.videoHeight) return null;
  const f = Math.min(r.width/video.videoWidth,r.height/video.videoHeight);
  const w = video.videoWidth*f, h = video.videoHeight*f;
  const x = (e.clientX-r.left-(r.width-w)/2)/w;
  const y = (e.clientY-r.top-(r.height-h)/2)/h;
  return x >= 0 && y >= 0 && x < 1 && y < 1 ? {x,y} : null;
}
video.onclick = e => {
  const xy = point(e);
  if (!owner && remoteInput && xy) send({op:"click",...xy});
};
video.addEventListener("wheel",e=>{
  const xy = point(e);
  if (!owner && remoteInput && xy) {
    e.preventDefault();
    send({op:"scroll",...xy,delta:Math.max(-650,Math.min(650,Math.round(e.deltaY*(e.deltaMode===1?18:1))))});
  }
},{passive:false});

if (owner) {
  el("tools").hidden = el("incoming").hidden = true;
  el("ownerTools").hidden = false;
  el("sideTitle").textContent = "Sua sessão";
  el("viewTitle").textContent = "Prévia enviada";
  el("roleHelp").textContent = "Crie uma senha exclusiva para esta sessão e compartilhe os códigos em particular.";
  el("pair").textContent = "Gerar oferta";
  el("outLabel").textContent = "Oferta para o operador";
  el("inLabel").textContent = "Resposta do operador";
  video.srcObject = canvas.captureStream(5);
  const enable = async path => {
    try {await local(path,"POST",{});video.srcObject = canvas.captureStream(5);await pollHost();}
    catch(error) {hint(error.message);}
  };
  el("share").onclick = () => enable("share");
  el("permit").onclick = () => enable("control");
  el("pause").onclick = async () => {
    authEpoch++;
    render(false,false);
    painter.fillStyle = "#060b13"; painter.fillRect(0,0,canvas.width,canvas.height);
    send({op:"state",live:false,control:false});
    try {await local("pause","POST",{});} catch {}
  };
}
render(false,false);
