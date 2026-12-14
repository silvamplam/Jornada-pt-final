# Agenda mediática da Mesa

Acesso pelo backoffice em **Mesa da Redação → Agenda mediática**. A consulta inicial pede as publicações da última hora. Os períodos disponíveis são 15 minutos, 1 hora, 3 horas e 6 horas. A interface usa a hora de Lisboa. Os cálculos usam instantes absolutos.

## Critérios

| Vista | Condição de entrada |
|---|---|
| Atualidade | A publicação tem hora conhecida e pertence ao intervalo escolhido, incluindo o instante de corte. |
| Atualizações | Uma peça anterior ao corte, ou sem hora de publicação, tem uma alteração observada no intervalo. |
| Contexto | O utilizador pediu expressamente as publicações das últimas 48 horas anteriores ao corte. |

A consulta normal aplica a janela na base de dados antes de devolver os títulos. A hora da recolha nunca substitui a da publicação. Uma edição de uma peça publicada dentro da janela fica assinalada na própria peça. Na vista de atualizações, o mesmo endereço de uma peça anterior conta uma vez, com a última alteração conhecida. A peça pode aparecer também no contexto pela sua data original. As contagens de vistas diferentes não devem ser somadas.

A primeira publicação basta para abrir um tema. A contagem de peças usa o par meio e endereço normalizado. O número de meios mede circulação. Uma conferência citada por vários meios continua a ter uma só origem factual. O agrupamento sugere temas a partir de nomes, equipas e palavras partilhadas. Títulos diferentes podem ficar em grupos separados mesmo quando tratam do mesmo assunto. «Em comum» permite seguir um nome através de várias histórias. Cada filtro recalcula as contagens sobre as peças selecionadas.

## Recolha

A tarefa própria da Agenda verifica os canais de cinco em cinco minutos. O intervalo de cada canal é um mínimo. Podem ocorrer atrasos por falha ou indisponibilidade da fonte. Um canal que falhe conserva os registos anteriores e volta a ser consultado com espera progressiva até seis horas. O painel indica falhas e leituras em atraso. A janela continua a excluir notícias antigas mesmo se todas as fontes falharem.

| Meios | Intervalo mínimo |
|---|---|
| RTP, Bola na Rede | 5 min |
| Notícias ao Minuto, Visão de Mercado, AS | 10 min |
| Futebol 365, BBC Sport | 15 min |
| Bancada | 60 min |
| Record, A BOLA | Peças existentes na Mesa por recolha manual |

Para o Record e A BOLA, a Agenda aceita os mesmos estados de processamento que a Mesa. Entram as peças detetadas, normalizadas ou prontas para revisão. Ficam de fora os duplicados, as peças rejeitadas e as que tiveram falhas de processamento. A consulta mantém o estado editorial de cada peça.

Para cada canal RSS, o coletor aceita apenas a lista configurada de endereços HTTPS. Não segue ligações dos artigos. Os títulos, ligações e datas são extraídos em memória. A Agenda conserva metadados, o título anterior quando há alteração e o estado técnico de cada canal. Uma alteração observada pode ser apenas uma mudança de título. O RSS pode omitir mudanças no corpo do texto. Na Mesa manual, a data de modificação ou uma segunda versão guardada permitem assinalar uma revisão.

Os pedidos usam ETag e Last-Modified quando disponíveis. Um canal sem diferenças não envia títulos para armazenamento. A escrita em lote atualiza apenas as linhas alteradas. A manutenção remove as linhas sem atividade há mais de 72 horas em cada ciclo concluído. A consulta devolve até 600 peças, com indicação de corte. O navegador atualiza a consulta ativa a cada cinco minutos enquanto estiver visível. O contexto só se consulta a pedido.

## Operação

A migração cria o armazenamento privado e as funções de serviço. Ao instalar, o agendador fica desligado. A aplicação usa as extensões pg_cron e pg_net já usadas no projeto. Os procedimentos públicos só concedem execução à função de serviço. A sessão de administrador é verificada pelo middleware. A tarefa usa um código descartável com validade de 90 segundos e uma reserva de execução de 75 segundos.

**Atualizar** consulta os canais cujo intervalo já decorreu. **Gerir recolha** permite ativar ou pausar a tarefa. Ao ativar, a primeira consulta começa de imediato. O agendamento requer a rota de produção em jornada.pt. Máximo de 288 chamadas agendadas por dia, com uma reserva e uma conclusão em lote por ciclo normal. A pausa retira apenas a tarefa jornada-media-agenda-v1. Uma execução já iniciada pode terminar. A recolha manual e as regras de acesso das fontes existentes mantêm-se.

## Verificação local

Executar a partir da raiz do projeto.

```sh
node --import tsx --test lib/redacao-automatica/agenda/*.test.ts lib/redacao-automatica/newsroom-current-feed-automation.test.ts lib/redacao-automatica/page-loaders/http-page-loader.test.ts
npm run build
```

O teste SQL em `supabase/sql/test-newsroom-media-agenda.sql` destina-se a uma base local vazia com as migrações da Agenda aplicadas. Verifica os estados aceites pela Mesa, os filtros das escritas de estado, permissões, exclusão entre janelas, retenção da data original, idempotência, concorrência e consumo único do código de execução. Termina com rollback.
