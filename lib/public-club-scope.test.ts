import { strict as assert } from "node:assert";
import test from "node:test";
import { createClubScope, currentClubSeason } from "./public-club-scope";

const portugal = createClubScope([
  {name:"Sport Lisboa e Benfica", code:"BEN"}, {public_name:"FC Porto"}, {name:"Sporting CP"},
  {name:"CD Nacional"}, {name:"Vitória SC"}, {name:"Estoril Praia"}, {slug:"academico-de-viseu"},
]);
const england = createClubScope([{name:"Manchester City FC"}, {name:"Manchester United FC"}, {name:"Chelsea FC"}]);

test("o clube determina o separador, mesmo fora da competição ou da zona do clube", () => {
  for (const label of ["BENFICA | Taça da Liga", "Taça de Portugal · FC Porto", "Futebol feminino | Benfica",
    "CONFERÊNCIA DE IMPRENSA | Antevisão do Sporting-Santa Clara", "A. Viseu | Formação",
    "Liga Conferência | Vitória de Guimarães", "Estoril | Mercado", "Nacional | Arbitragem"]) {
    assert.ok(portugal({label}), label);
  }
  assert.ok(portugal({timeLabel:"15:29 · PORTO | Preparação do clássico"}));
  assert.ok(portugal({title:'Borevkovic quer que o Vitória o compre. "Isto é a minha casa"'}));
  assert.ok(portugal({title:"Porque é que o Benfica chamou Ivanovic de volta já em janeiro?"}));
  assert.equal(createClubScope([])({label:"Benfica"}), false);
});

test("o mesmo duelo e o mesmo negócio pertencem aos dois separadores", () => {
  for (const story of [{label:"Liga dos Campeões | Chelsea 1-2 Benfica"},
    {title:"Chelsea admite ceder Quenda ao Sporting"}, {timeLabel:"14:30 · Porto-Manchester City"}]) {
    assert.ok(portugal(story));
    assert.ok(england(story));
  }
  assert.ok(england({title:"Quatro erros custaram golos ao City"}));
  assert.ok(createClubScope([{name:"SSC Napoli"}])({title:"Nápoles procura avançado"}));
  assert.ok(createClubScope([{name:"Paris Saint-Germain"}])({label:"PSG | Taça de França"}));
});

test("menções históricas, locais e nomes de outros clubes não são pertença", () => {
  for (const title of ["Ex-treinador do Benfica assina pelo Chelsea", "O guarda-redes que passou pelo Porto regressa a Londres",
    "O Chelsea contratou um ex-Sporting", "A cidade do Porto acolhe a partida", "Nacional de Montevideu apresenta reforço",
    "Uma vitória no campeonato nacional", "Vitória de Setúbal inaugura loja", "Sporting de Gijón abre a temporada",
    "Ben marca na estreia", "Técnico que treinou o Benfica muda de clube", "Benfica de Castelo Branco defende a liderança"]) {
    assert.equal(portugal({title}), false, title);
  }
  assert.equal(england({title:"Leicester City vence o Leeds United"}), false);
  assert.equal(portugal({label:"Mercado", linkUrl:"/noticias/o-porto-na-corrida"}), false);
  assert.equal(portugal({title:"Sporting Clube de Braga fecha a época"}), false);
  assert.equal(createClubScope([{name:"Benfica B"}])({label:"Benfica"}), false);
  assert.equal(createClubScope([{name:"Inter de Milão"}])({title:"Inter Miami contrata central"}), false);
});

test("a época atual aceita o intervalo do calendário sem tomar uma época passada ou futura", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  assert.equal(currentClubSeason({ is_current: true }, now), true);
  assert.equal(currentClubSeason({ starts_on:"2026-08-01", ends_on:"2027-06-30" }, now), true);
  assert.equal(currentClubSeason({ starts_on:"2025-08-01", ends_on:"2026-06-30" }, now), false);
  assert.equal(currentClubSeason({ starts_on:"2027-08-01", ends_on:"2028-06-30" }, now), false);
});
