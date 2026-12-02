const encoder = new TextEncoder();
const decoder = new TextDecoder();
const protocol = "ponte-1";
const maxCode = 30000;
const cryptoApi = () => globalThis.crypto;
export const ice = {iceServers:[{urls:"stun:stun.l.google.com:19302"}]};

function b64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}
function raw(value) {
  if (!/^[a-z0-9_-]+$/i.test(value)) throw new Error("Código inválido.");
  return Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")), c => c.charCodeAt(0));
}

export function salt() {return b64(cryptoApi().getRandomValues(new Uint8Array(18)));}

export async function keyFor(password, id) {
  if (password.length < 8 || password.length > 128 || raw(id).length !== 18) {
    throw new Error("A senha precisa ter entre 8 e 128 caracteres.");
  }
  const {subtle} = cryptoApi();
  const seed = await subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return subtle.deriveKey({name:"PBKDF2", salt:raw(id), iterations:600000, hash:"SHA-256"},
    seed, {name:"AES-GCM", length:256}, false, ["encrypt","decrypt"]);
}

export async function seal(key, id, description) {
  const iv = cryptoApi().getRandomValues(new Uint8Array(12));
  const payload = encoder.encode(JSON.stringify({type:description.type,sdp:description.sdp}));
  const box = await cryptoApi().subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(protocol+"."+id)},key,payload);
  return [protocol,id,b64(iv),b64(box)].join(".");
}

export function codeId(code) {
  code = code.trim();
  if (code.length > maxCode) throw new Error("Código muito longo.");
  const bits = code.split(".");
  if (bits.length !== 4 || bits[0] !== protocol || raw(bits[1]).length !== 18 || raw(bits[2]).length !== 12) {
    throw new Error("Confira se copiou o código completo.");
  }
  return bits[1];
}

export async function openBox(key, id, code, type) {
  if (codeId(code) !== id) throw new Error("O código pertence a outra sessão.");
  const [, , iv, box] = code.trim().split(".");
  let desc;
  try {
    const plain = await cryptoApi().subtle.decrypt({name:"AES-GCM",iv:raw(iv),additionalData:encoder.encode(protocol+"."+id)},key,raw(box));
    desc = JSON.parse(decoder.decode(plain));
  } catch {
    throw new Error("A senha ou o código de sessão não conferem.");
  }
  if (desc.type !== type || typeof desc.sdp !== "string" || !desc.sdp.startsWith("v=0")) {
    throw new Error("O código não contém a etapa esperada.");
  }
  return desc;
}

export async function gather(pc) {
  if (pc.iceGatheringState === "complete") return;
  await new Promise((resolve) => {
    const complete = () => {if(pc.iceGatheringState === "complete") finish();};
    const timer = setTimeout(finish, 8500);
    function finish() {
      clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange",complete);
      resolve();
    }
    pc.addEventListener("icegatheringstatechange",complete);
    complete();
  });
}
