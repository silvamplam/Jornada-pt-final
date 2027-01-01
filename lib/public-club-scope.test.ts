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

test("a comparação sobre Pavlidis e as perguntas com Como não são notícias do clube italiano", () => {
  const italy = createClubScope([{ name: "Como 1907", public_name: "Como", code: "COM" }]);
  const pavlidis = { label: "BENFICA | PAVLIDIS",
    title: "Pavlidis marcou em 28 jogos tantos golos como em cada uma das duas épocas anteriores" };
  assert.equal(italy(pavlidis), false);
  assert.equal(portugal(pavlidis), true);
  for (const title of ["Como joga o Benfica?", "Como vence o Sporting fora de casa?",
    "COMO PODE O PORTO SER CAMPEÃO?", "Como o Braga conseguiu chegar à final",
    "O Benfica anuncia o jogador como reforço", "Passeio no lago de Como", "Ex-técnico do Como vai para França"]) {
    assert.equal(italy({ title }), false, title);
  }
});

test("Como entra por identificação do clube, antetítulo, adversário ou marcador", () => {
  for (const team of [{name:"Como 1907"}, {public_name:"Como", code:"COMO"}]) {
    const italy = createClubScope([team]);
    for (const title of ["Como 1907", "O Como visita Portugal", "Benfica defronta o Como",
      "Como-Lecce", "Lecce–Como", "Como 2-1 Lecce", "Como anuncia reforço", "Como joga o Como?"]) {
      assert.equal(italy({ title }), true, title);
    }
    assert.ok(italy({ label:"COMO | Mercado" }));
    assert.ok(italy({ timeLabel:"13:25 · Como | Taça de Itália" }));
  }
  assert.equal(portugal({title:"Como 1907"}), false);
  assert.ok(createClubScope([{name:"Como"},{name:"Juventus"}])({title:"Como joga a Juventus?"}));
});

test("a época atual aceita o intervalo do calendário sem tomar uma época passada ou futura", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  assert.equal(currentClubSeason({ is_current: true }, now), true);
  assert.equal(currentClubSeason({ starts_on:"2026-08-01", ends_on:"2027-06-30" }, now), true);
  assert.equal(currentClubSeason({ starts_on:"2025-08-01", ends_on:"2026-06-30" }, now), false);
  assert.equal(currentClubSeason({ starts_on:"2027-08-01", ends_on:"2028-06-30" }, now), false);
});
