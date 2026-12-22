# Agenda mediática da Mesa

Acesso pelo backoffice em **Mesa da Redação → Agenda mediática**. A consulta inicial pede as publicações da última hora. Os períodos disponíveis são 15 minutos, 1 hora, 3 horas e 6 horas. A interface usa a hora de Lisboa. Os cálculos usam instantes absolutos.

## Critérios

| Vista | Condição de entrada |
|---|---|
| Atualidade | A publicação tem hora conhecida e pertence ao intervalo escolhido, incluindo o instante de corte. |
| Atualizações | Uma peça anterior ao corte, ou sem hora de publicação, tem uma alteração observada no intervalo. |
| Contexto | O utilizador pediu expressamente as publicações das últimas 48 horas anteriores ao corte. |
| Capas | A peça ocupa um dos primeiros cinco lugares do bloco principal na última leitura válida. A consulta é independente da janela de atualidade. |

A consulta normal aplica a janela na base de dados antes de devolver os títulos. A hora da recolha nunca substitui a da publicação. Uma edição de uma peça publicada dentro da janela fica assinalada na própria peça. Na vista de atualizações, o mesmo endereço de uma peça anterior conta uma vez, com a última alteração conhecida. A peça pode aparecer também no contexto pela sua data original. As contagens de vistas diferentes não devem ser somadas.

A primeira publicação basta para abrir um tema. A contagem de peças usa o par meio e endereço normalizado. Em A BOLA, o identificador no fim do endereço permite reconhecer a mesma peça se mudar o título ou a ligação. O número de meios mede circulação. Uma conferência citada por vários meios continua a ter uma só origem factual. O agrupamento sugere temas a partir de nomes, equipas e palavras partilhadas. Títulos diferentes podem ficar em grupos separados mesmo quando tratam do mesmo assunto. «Em comum» permite seguir um nome através de várias histórias. Cada filtro recalcula as contagens sobre as peças selecionadas.

## Recolha

A tarefa própria da Agenda verifica os canais de cinco em cinco minutos. Um canal que falhe conserva os registos anteriores e volta a ser consultado com espera progressiva até seis horas. Se expirar o tempo da primeira ligação de um canal RSS ou XML sem qualquer leitura bem-sucedida, a tarefa tenta uma vez no ciclo seguinte. Esta exceção não se aplica a respostas de erro HTTP. O painel indica falhas e leituras em atraso. A janela continua a excluir notícias antigas mesmo se todas as fontes falharem.

## Cobertura e seleção

**Todos os meios** reúne 50 publicações. **Portugal** inclui os 34 meios nacionais e regionais. Os atalhos para regionais e internacionais permitem isolar cada grupo. As sete **Fontes oficiais** têm uma consulta separada. Cada entidade conta como fonte apenas nessa consulta. Um comunicado e as notícias que lhe dão seguimento nunca somam meios entre si.

| Grupo | Fontes configuradas |
|---|---|
| Desporto em Portugal | A BOLA, Bancada, Bola na Rede, Fair Play, Futebol 365, GoalPoint, Maisfutebol, Record, Transfermarkt PT, Visão de Mercado, zerozero |
| Generalistas, rádio e televisão | CNN Portugal, Diário de Notícias, Expresso, Notícias ao Minuto, Observador, Público, RTP, SIC Notícias |
| Regionais | Diário As Beiras, Diário de Aveiro, Diário de Coimbra, Diário de Leiria, Diário de Viseu, Diário do Distrito, Funchal Notícias, JM Madeira, Mais Guimarães, Notícias de Coimbra, O Minho, O Mirante, Postal do Algarve, Rádio Geice, Sul Informação |
| Internacionais | AS, BBC Sport, Corriere dello Sport, Foot Mercato, Gazeta Esportiva, La Gazzetta dello Sport, L’Équipe, MARCA, Mundo Deportivo, RMC Sport, Sky Sports, The Guardian, The Independent, TuttoMercatoWeb, Tuttosport, ge.globo |
| Fontes oficiais | FIFA, Famalicão, Gil Vicente, Moreirense, Nacional, UEFA, Vitória SC |

A seleção do grupo ou da fonte aplica-se na base de dados antes do limite de 600 peças. Quando a lista é truncada, a pesquisa e os totais referem-se à parte carregada. Para consultar uma fonte menos representada, selecionar o respetivo nome. A pesquisa por texto e o filtro de setor atuam sobre essa seleção. Os canais generalistas podem cobrir só parte do desporto disponível no jornal.

Os canais de desporto e as secções identificadas pelo jornal têm prioridade. Num canal misto exigem-se sinais desportivos nas categorias, no endereço ou no título. O coletor rejeita anúncios, passatempos, chamadas de apostas, páginas de transmissão, títulos vazios e outras fórmulas promocionais identificadas em `quality.ts`. Uma repetição do mesmo título no mesmo meio conta uma única vez. Dois órgãos distintos podem divulgar o mesmo título. Os filtros são heurísticos e podem falhar. Nenhum filtro da Agenda altera o arquivo, os textos ou o estado editorial da Mesa.

## Frequências

| Meios e entidades | Intervalo mínimo |
|---|---|
| Bola na Rede, Maisfutebol, RTP, zerozero | 5 min |
| A BOLA (mapa XML de notícias), AS, Notícias ao Minuto, Observador, Visão de Mercado | 10 min |
| Capas de A BOLA e zerozero | 15 min |
| Capa do Record | Consulta manual, com intervalo mínimo de 15 min |
| BBC Sport, CNN Portugal, Expresso, Futebol 365, L’Équipe, SIC Notícias, Sky Sports | 15 min |
| Corriere dello Sport, Diário As Beiras, Diário de Aveiro, Diário de Coimbra, Diário de Leiria, Diário de Notícias, Diário de Viseu, Diário do Distrito, Famalicão, Foot Mercato, Gazeta Esportiva, Gil Vicente, JM Madeira, La Gazzetta dello Sport, MARCA, Mais Guimarães, Moreirense, Mundo Deportivo, Nacional, O Minho, Público, RMC Sport, Sul Informação, The Guardian, The Independent, TuttoMercatoWeb, Tuttosport, Vitória SC, ge.globo | 30 min |
| Bancada, FIFA, Fair Play, Funchal Notícias, GoalPoint, Notícias de Coimbra, O Mirante, Postal do Algarve, Rádio Geice, Transfermarkt PT, UEFA | 60 min |
| Record e A BOLA, textos integrais | Recolha manual na Mesa |

A Agenda consulta apenas o RSS de notícias do Maisfutebol. O adaptador de artigos e a recolha de páginas continuam desligados. O leitor de cópias locais do Maisfutebol reconhece também os blocos de manchete, destaques e crónicas. O Jogo continua suspenso. Os canais de notícias em XML exigem uma data de publicação explícita. A data de atualização do mapa não vale como data de publicação.

Cada ciclo admite oito pedidos simultâneos. Após 27 segundos deixa de iniciar pedidos e conserva os canais pendentes para o ciclo seguinte. Um canal consultado com sucesso pode devolver zero títulos elegíveis. O indicador de leitura distingue a disponibilidade do canal da contagem de meios que efetivamente publicaram.

Para os artigos importados manualmente do Record e de A BOLA, a Agenda aceita os mesmos estados de processamento que a Mesa. Entram as peças detetadas, normalizadas ou prontas para revisão. Ficam de fora os duplicados, as peças rejeitadas e as que tiveram falhas de processamento. O estado da peça na Mesa prevalece sobre a entrada correspondente no XML. A Agenda conserva a primeira hora de publicação confirmada.

Para cada canal RSS ou mapa XML de notícias, o coletor aceita apenas a lista configurada de endereços HTTPS. Não segue ligações dos artigos. Os títulos, ligações e datas são extraídos em memória. A Agenda conserva metadados, o título anterior quando há alteração e o estado técnico de cada canal. Uma alteração observada pode ser apenas uma mudança de título. O RSS pode omitir mudanças no corpo do texto. Na Mesa manual, a data de modificação ou uma segunda versão guardada permitem assinalar uma revisão.

Os pedidos usam ETag e Last-Modified quando disponíveis. Um canal sem diferenças não envia títulos para armazenamento. A escrita em lote atualiza apenas as linhas alteradas. A manutenção remove as linhas sem atividade há mais de 72 horas em cada ciclo concluído. A consulta devolve até 600 peças, com indicação de corte. O navegador atualiza a consulta ativa a cada cinco minutos enquanto estiver visível. O contexto só se consulta a pedido.

## Capas

A vista mostra a ordem dos destaques na capa de A BOLA, no rotador do zerozero e no bloco de manchetes do Record. O botão **Consultar capa do Record** só pede a capa e respeita a autorização manual da fonte. A recolha agendada nunca consulta o Record. A leitura é direta, sem navegador adicional. Não se seguem os links dos artigos.

A hora de publicação vem do mapa XML, do RSS ou de uma peça já recolhida na Mesa. Se faltar, a vista assinala a ausência. As horas de entrada, mudança de posição e saída correspondem às leituras em que foram observadas. Uma troca de posições não cria uma notícia nem conta como atualização do texto. A peça pode continuar em capa depois de sair da janela de atualidade.

A Agenda guarda cada período em que a notícia ocupou uma posição. Uma falha ou uma página sem posições reconhecíveis conserva a última leitura válida. A vista avisa quando essa leitura tem mais de 30 minutos. Só sugere temas em comum entre capas recentes, sem falhas e com hora de publicação conhecida. A coincidência é uma pista para a redação.

A consulta de capas devolve as posições atuais e as posições anteriores mais recentes das últimas 24 horas, até 51 registos no total. Os períodos encerrados são eliminados após 72 horas. A Agenda só carrega este histórico quando se abre a vista. Os restantes separadores conservam as suas contagens.

## Operação

Na instalação inicial, a primeira migração cria o armazenamento privado e as funções de serviço e deixa o agendador desligado.

Para acrescentar **Capas** a uma instalação existente, aplicar a migração `supabase/migrations/20261222091417_newsroom_agenda_capas.sql` e publicar o código correspondente. A migração mantém o estado do agendador. Se estiver ativo, a nova versão da Agenda inclui o XML de A BOLA e as duas capas automáticas no próximo ciclo elegível. Se estiver pausado, a consulta continua disponível a pedido. Sem a migração, a aplicação conserva os canais anteriores e oculta o separador.

A aplicação usa as extensões pg_cron e pg_net já usadas no projeto. Os procedimentos públicos só concedem execução à função de serviço. A sessão de administrador é verificada pelo middleware. A tarefa usa um código descartável com validade de 90 segundos e uma reserva de execução de 75 segundos.

**Atualizar** consulta os canais cujo intervalo já decorreu. **Gerir recolha** permite ativar ou pausar a tarefa. Ao ativar, a primeira consulta começa de imediato. O agendamento requer a rota de produção em jornada.pt. Máximo de 288 chamadas agendadas por dia, com uma reserva e uma conclusão em lote por ciclo normal. A pausa retira apenas a tarefa jornada-media-agenda-v1. Uma execução já iniciada pode terminar. A recolha manual e as regras de acesso das fontes existentes mantêm-se.

## Verificação local

Executar a partir da raiz do projeto.

```sh
node --import tsx --test lib/redacao-automatica/agenda/*.test.ts lib/redacao-automatica/article-parsers.test.ts lib/redacao-automatica/newsroom-current-feed-automation.test.ts lib/redacao-automatica/page-loaders/http-page-loader.test.ts
npm run build
```

O teste SQL em `supabase/sql/test-newsroom-media-agenda.sql` destina-se a uma base local vazia com as migrações da Agenda aplicadas. Verifica a separação de meios e fontes oficiais, o limite por seleção, os estados aceites pela Mesa, os filtros das escritas de estado, permissões, exclusão entre janelas, retenção da data original, idempotência, concorrência e consumo único do código de execução. Termina com rollback.

Em seguida, na mesma base local isolada, executar `supabase/sql/test-newsroom-media-agenda-capas.sql`. O teste verifica as permissões, as trocas de posição, saídas e regressos, a conservação da hora original e a correspondência entre títulos do XML e artigos manuais. As alterações do teste são revertidas.
