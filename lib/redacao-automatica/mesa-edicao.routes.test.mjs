import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, test } from "node:test";

const origin = "https://mesa.invalid";
const previous = { fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
process.env.NEXT_PUBLIC_SUPABASE_URL = origin;
process.env.SUPABASE_SERVICE_ROLE_KEY = "local-test";
const hook = registerHooks({
  resolve(specifier, context, next) { return next(specifier === "server-only" ? "node:module" : specifier, context); },
});
after(() => {
  hook.deregister();
  globalThis.fetch = previous.fetch;
  if (previous.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.url;
  if (previous.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.key;
});

const edition = await import("../../app/api/admin/editorial/redacao-automatica/mesa/edicao/route.ts");
const batch = await import("../../app/api/admin/editorial/redacao-automatica/publicacao-lote/route.ts");
const id = "80000000-0000-4000-8000-000000000001";
const at = "2026-12-27T14:00:00.123456+00:00";
const token = "b".repeat(32);
const payload = { action:"confirm",day:id,at,token };
function post(handler, data, requestOrigin=origin) {
  return handler(new Request(origin+"/api/admin/editorial",{
    method:"POST",headers:{origin:requestOrigin,"Content-Type":"application/json"},body:JSON.stringify(data),
  }));
}
function intercept(handle) {
  const calls = [];
  globalThis.fetch = async (input,init) => {
    const url = new URL(input);
    assert.equal(url.origin,origin);
    const call = { table:url.pathname.split("/").pop(), url, data:init.body && JSON.parse(init.body), method:init.method ?? "GET" };
    calls.push(call);
    return handle(call);
  };
  return calls;
}

test("abrir só lê uma vez e confirmar exige a mesma origem, hora exata e versão", async () => {
  const view = { day:{id},at,token,page:{slots:[],latest:[],games:[]},articles:[],sources:[] };
  const calls=intercept(({table,method,data})=>{
    assert.equal(table,"newsroom_mesa_edition_v1");
    assert.equal(method,"POST");
    return Response.json([{edition:data.p_token ? {confirmed:id,through:at,remaining:false} : view}]);
  });
  const result=await edition.GET();
  assert.equal(result.status,200);
  assert.match(result.headers.get("cache-control"),/no-store/);
  assert.deepEqual(await result.json(),view);
  assert.equal((await post(edition.POST,payload,"https://other.invalid")).status,403);
  for (const patch of [{action:"open"},{day:"invalid"},{token:null},{at:"?"}]) {
    assert.equal((await post(edition.POST,{...payload,...patch})).status,400);
  }
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].data,{});
  assert.equal((await post(edition.POST,payload)).status,200);
  assert.deepEqual(calls[1].data,{p_day:id,p_at:at,p_token:token});
});

test("jornada ambígua, revisão ultrapassada ou resposta vazia deixam a revisão pendente",async()=>{
  for (const [message,status] of [["edition-ambiguous",409],["edition-changed",409],["",503]]) {
    const calls=intercept(()=> message ? Response.json({message},{status:400}) : Response.json([]));
    const result=await post(edition.POST,payload);
    assert.equal(result.status,status);
    assert.equal(calls.length,1);
    assert.ok((await result.json()).error);
  }
});

const articles=Array.from({length:10},(_,i)=>({
  index:i+1,key:String(i+1).padStart(2,"0"),label:"LIGA",title:"Notícia "+(i+1),subtitle:"Pós-título",body:"Texto integral.",
}));
const plan={action:"preflight",matchdayId:id,author:"Redação Jornada",articles};
function readOnly(existing=[]) {
  return intercept(({table,method})=>{
    assert.equal(method,"GET");
    if (table==="matchdays") return Response.json([{id,season_id:id}]);
    if (table==="seasons") return Response.json([{id,competition_id:id}]);
    if (table==="editorial_articles") return Response.json(existing);
    throw new Error("Leitura inesperada · "+table);
  });
}

test("um lote de dez artigos resolve os dez endereços numa única consulta", async ()=>{
  const calls=readOnly();
  const result=await post(batch.POST,plan);
  const data=await result.json();
  assert.equal(result.status,200,JSON.stringify(data));
  assert.equal(data.items.length,10);
  assert.ok(data.items.every(item=>item.mode==="create"));
  const lookups=calls.filter(c=>c.table==="editorial_articles");
  assert.equal(lookups.length,1);
  assert.equal(lookups[0].url.searchParams.get("slug"),"in.("+data.items.map(i=>i.slug).join(",")+")");
});

test("o lote continua a recusar uma colisão, mesmo que surja no meio da lista", async ()=>{
  const calls=readOnly([{id,slug:"noticia-7",status:"published",matchday_id:id,title:"Outro tema"}]);
  const result=await post(batch.POST,plan);
  assert.equal(result.status,409);
  assert.equal((await result.json()).error,"slug-collision");
  assert.equal(calls.filter(c=>c.table==="editorial_articles").length,1);
  const retry=readOnly();
  const duplicate=await post(batch.POST,{...plan,articles:[articles[0],{...articles[1],title:articles[0].title}]});
  assert.equal(duplicate.status,409);
  assert.equal(retry.filter(c=>c.table==="editorial_articles").length,0);
});

test("legendas inválidas param o lote antes de aceder à base de dados",async()=>{
  const calls=readOnly();
  for (const imageCaption of ["   ","x".repeat(601),"Foto [/JORNADA_ARTIGO_V1]"]) {
    const res=await post(batch.POST,{action:"publish_item",article:articles[0],imageCaption});
    assert.equal(res.status,400);
    assert.equal((await res.json()).error,"invalid-caption");
  }
  assert.equal(calls.length,0);
});
