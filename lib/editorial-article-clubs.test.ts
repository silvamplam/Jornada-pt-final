import test from "node:test";
import assert from "node:assert/strict";
import { articleClubsFromForm, articleClubOptions, type ClubSeason } from "./editorial-article-clubs";
import { createClubScope } from "./public-club-scope";

const slb = "aaaa1111-1111-1111-1111-111111111111";
const monza = "22222222-2222-2222-2222-222222222222";

function form(ids?: unknown, previous?: unknown) {
  const values = new FormData();
  if (ids !== undefined) values.set("club_ids", JSON.stringify(ids));
  if (previous !== undefined) values.set("previous_club_ids", JSON.stringify(previous));
  return values;
}

test("a seleção não altera fichas antigas nem substitui uma decisão posterior sem intervenção", () => {
  for (const data of [form(), form(null,null), form([],[]), form([slb],[slb])]) {
    assert.deepEqual(articleClubsFromForm(data), {});
  }
  assert.deepEqual(articleClubsFromForm(form([slb.toUpperCase(),monza],null)),
    {club_ids:[slb,monza], previous_club_ids:null});
  assert.deepEqual(articleClubsFromForm(form([], [slb])), {club_ids:[],previous_club_ids:[slb]});
  assert.deepEqual(articleClubsFromForm(form(null,[])), {club_ids:null,previous_club_ids:[]});
});

test("seleções inválidas ou duplicadas não são interpretadas como automáticas", () => {
  const duplicate = form([]);
  duplicate.append("club_ids", "null");
  const invalid = form();
  invalid.append("club_ids", "[]txt");
  for (const data of [duplicate, invalid, form([slb,null]), form([slb, slb.toUpperCase()]),
    form(["porto"]), form([[slb]]), form(slb), form([slb], ["erro"])]) {
    assert.equal(articleClubsFromForm(data), null);
  }
});

test("o diretório usa os participantes das ligas na época em curso sem duplicar nem confundir o Como", () => {
  const row: ClubSeason = {
    label:"2026/27", competition:{slug:"liga-portugal"}, is_current:false,
    starts_on:"2026-07-01", ends_on:"2027-06-30",
    members: [{status:"active", team:{id:slb,name:"Sport Lisboa e Benfica",public_name:"Benfica"}},
      {status:"inactive",team:{id:"inativo",name:"Inativo"}}, {status:null, team:null}]
  };
  const italian:ClubSeason = {...row, competition:{slug:"serie-a"}, is_current:true,
    members:[{status:"active",team:{id:monza,name:"AC Monza"}},{status:"active", team:{id:"it",name:"Como"}}]};
  const result = articleClubOptions([row,row,italian,
    {...italian, competition:{slug:"taça"}, members:[{status:null,team:{id:"t",name:"Taça"}}]},
    {...row,ends_on:"2025-01-01",members:[{status:null,team:{id:"old",name:"Antigo"}}]}],
    new Date("2027-01-01T10:00:00Z"));
  assert.deepEqual(result.map(c=>[c.label,c.league]),[["AC Monza","Serie A"],["Benfica","1ª Liga"],["Como","Serie A"]]);
  const suggest=(title:string,label:string)=>result.filter(team=>createClubScope([team])({title,label})).map(t=>t.id);
  assert.deepEqual(suggest("Pavlidis marcou tantos golos como na época anterior","BENFICA | Pavlidis"),[slb]);
  assert.deepEqual(suggest("Monza recebe uma oferta","Benfica | Mercado"),[monza,slb]);
});
