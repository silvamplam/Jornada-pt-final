// Run from the repository root with node --import tsx --test lib/editorial-responsibility.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { setTimeout as pause } from "node:timers/promises";
registerHooks({resolve(specifier,ctx,next) {
  return specifier === "server-only" ? { url:"node:fs", shortCircuit:true } : next(specifier,ctx);
}});
const { cleanDeclaration, declarationFromForm, validCursor } = await import("./editorial-responsibility.ts");
const { articleResponsibilityHeaders, withArticleResponsibility } = await import("./editorial-responsibility.server.ts");
const { GET } = await import("../app/api/admin/editorial/artigos/responsabilidade/route.ts");
const header = "x-jornada-editorial";
const payload = () => JSON.parse(Buffer.from(articleResponsibilityHeaders()[header],"base64").toString("utf8"));

test("a assinatura, a sessão e a rota nunca atribuem o texto ao dot", () => {
  const form = new FormData();
  form.set("author","Redação Jornada");
  form.set("responsibility_publication","scheduled");
  form.set("responsibility_publication_name","Antevisões");
  assert.deepEqual(declarationFromForm(form),{ steps:{ publication:{actor:"scheduled",name:"Antevisões"} } });
  assert.deepEqual(cleanDeclaration({via:"league",access:"owner",steps:{writing:{actor:"generation"},review:{actor:"constructor"}}}),{});
});
test("editor separa nome, modelo, motivo e referência sem aceitar prova forjada", () => {
  const row=cleanDeclaration({steps:{writing:{actor:"dot",model:"m-1",evidence:"system"},
    correction:{actor:"journalist",name:"Sofia",model:"não usado"}},reason:"Ação \r\n revista",reference:"https://site.test/a?token=redacted"});
  assert.deepEqual(row,{steps:{writing:{actor:"dot",model:"m-1"},correction:{actor:"journalist",name:"Sofia"}},reason:"Ação revista"});
  assert.equal(cleanDeclaration({reason:"á".repeat(300)}).reason.length,240);
});
test("publicações concorrentes têm contexto distinto, sem cookies nem cabeçalhos do navegador", async () => {
  const run = (via,token,actor,delay) => withArticleResponsibility(new Request("https://test.invalid/api/admin/editorial/artigos",{
    headers:{cookie:"jornada_admin_session="+token,[header]:"forged"},
  }),via,{steps:{writing:{actor}},access:"owner"},async()=>{
    await pause(delay);
    const data=payload();
    assert.equal(data.via,via);
    assert.equal(data.steps.writing.actor,actor);
    assert.equal(data.access,via==="editor"?"newsroom":"owner");
    assert.ok(!JSON.stringify(data).includes(token));
    return data.requestId;
  });
  const ids=await Promise.all([run("editor","r1.private","dot",12),run("batch","v1.private","api",1)]);
  assert.notEqual(ids[0],ids[1]);
  assert.deepEqual(articleResponsibilityHeaders(),{});
});
test("leitura privada e paginada usa um só pedido e rejeita identificadores inválidos antes da rede",async()=>{
  for(const cursor of ["","-1","1.5","9e3","9223372036854775808","1&select=*"]) assert.equal(validCursor(cursor),false);
  const oldFetch=globalThis.fetch;
  const article="00000000-0000-4000-8000-000000000001";
  const request = suffix=>new Request("https://test.invalid/api/admin/editorial/artigos/responsabilidade?article="+suffix);
  let calls=0;
  process.env.NEXT_PUBLIC_SUPABASE_URL="http://127.0.0.1:12345";
  process.env.SUPABASE_SERVICE_ROLE_KEY="local-test";
  try{
    globalThis.fetch=async (url,options)=>{
      calls++;
      assert.match(url,/^http:\/\/127.0.0.1:12345\/rest\/v1\/rpc\/editorial_responsibility_v1$/);
      assert.deepEqual(JSON.parse(options.body),{p_article:article,p_before:"20"});
      return Response.json([{sheet:{events:[],next:null}}]);
    };
    assert.equal((await GET(request("bogus"))).status,400);
    assert.equal((await GET(request(article+"&before=0"))).status,400);
    assert.equal(calls,0);
    const response=await GET(request(article+"&before=20"));
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/private, no-store/);
    assert.equal(calls,1);
    globalThis.fetch=async()=>Response.json({error:"private error"},{status:500});
    const failed=await GET(request(article));
    assert.equal(failed.status,503);
    assert.doesNotMatch(await failed.text(),/private error/);
  } finally { globalThis.fetch=oldFetch; }
});
