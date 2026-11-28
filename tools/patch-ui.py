import sys

path = sys.argv[1]
src = open(path, encoding="utf8").read()

LE_OLD = 'async function Le(s,e={},t){return(typeof window!=="undefined"&&window.__TAURI_INTERNALS__&&window.__TAURI_INTERNALS__.invoke)?window.__TAURI_INTERNALS__.invoke(s,e,t):Promise.resolve()}'
LE_NEW = 'async function Le(s,e={},t){if(String(s).startsWith("plugin:"))return Promise.resolve();const r=await fetch("/rpc/"+encodeURIComponent(s),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(e)});const j=await r.json();if(!r.ok)throw new Error(j&&j.error||r.statusText);return j}'

UU_OLD = 'function uu(s,e){return ci?iH(s,t=>e(t.payload)):Promise.resolve(()=>{})}'
UU_NEW = 'let __es;const __ls={};function uu(s,e){if(!__es){__es=new EventSource("/events");__es.onmessage=m=>{try{const d=JSON.parse(m.data);(__ls[d.type]||[]).forEach(f=>f(d.data))}catch{}}}(__ls[s]??=[]).push(e);return Promise.resolve(()=>{__ls[s]=__ls[s].filter(f=>f!==e)})}'

patches = [
    ("const ci=!1;", "const ci=!0;"),
    (LE_OLD, LE_NEW),
    (UU_OLD, UU_NEW),
    ("function Hge(s,e){return Promise.resolve()}", 'function Hge(s,e){return Le("execute",{client:s,source:e})}'),
    ("function Bge(){return Promise.resolve([])}", 'function Bge(){return Le("clients")}'),
    ("function ate(s=!1){return Promise.resolve()}", 'function ate(s=!1){return Le("attach",{auto:!!s}).then(r=>{Array.isArray(r)&&x5(r);return r})}'),
]

for old, new in patches:
    n = src.count(old)
    if n != 1:
        sys.exit(f"expected exactly one match, found {n}: {old[:60]}")
    src = src.replace(old, new)

open(path, "w", encoding="utf8").write(src)
print(f"patched {len(patches)} sites in {path}")
