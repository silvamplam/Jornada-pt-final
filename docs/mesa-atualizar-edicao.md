# Atualizar edição

Esta vista da Mesa reúne o trabalho repetitivo de uma passagem da redação. A IA continua a investigar, a confirmar factos, a escrever e a decidir o que merece publicação e destaque, sob direção editorial. A ferramenta não escolhe títulos, fotografias, hierarquia ou fontes por conta própria.

## Operação

1. Na Mesa da Redação, abrir **Atualizar edição**. O sistema identifica a única jornada gerida. Se houver várias ou nenhuma, para sem escolher uma. A primeira leitura cobre seis horas. As seguintes partem do último intervalo confirmado, com 15 minutos de sobreposição.
2. Em **Fontes**, comparar os registos já recolhidos pela Agenda e pela Mesa com os artigos e rascunhos da jornada. A mesma ligação pode ter vários títulos. O título anterior fica visível quando existe. Os filtros separam novidades, revisões, fontes oficiais, coincidências e contexto. Deteções tardias e entradas sem hora confirmada ficam identificadas. Uma fonte associada pode ter servido de contexto. Uma semelhança de título exige avaliação editorial.
3. Em **Abordagens**, preparar uma linha por artigo proposto, novo ou a rever. Para uma revisão, associar a ficha de origem. **Apresentar à direção** guarda a lista sem criar artigos. Enviar a ligação privada dessa versão no chat e esperar por **Concluído**. Só o titular pode concluir. Um campo em branco mantém a abordagem proposta. O silêncio não vale como decisão. Reler a ficha concluída antes de redigir. Abrir **Preparar lote** para peças novas. A competição, a época, a jornada e a assinatura “Redação Jornada” vêm preenchidas. Conferir a assinatura e declarar os intervenientes conhecidos. Colar até 30 blocos no formato habitual da Jornada. Associar as fotografias pela numeração dos ficheiros. Para inserir as legendas em conjunto, colar uma linha por fotografia no primeiro campo, com dois algarismos, um espaço e a legenda com crédito. A ordem das linhas é livre. Uma lista incompleta ou repetida mantém os campos anteriores. A correção do texto preserva os créditos dos ficheiros.
4. **Publicar em Últimas** continua a exigir uma decisão. A verificação de endereços é agrupada e cada escrita revalida o destino. Uma colisão não autoriza substituir um artigo. As revisões com origem num Dossiê mantêm o percurso de continuidade e a confirmação de identidade. Um lote novo aberto pela edição não consome nem apaga um Dossiê em espera.
5. O lote novo bem-sucedido regressa a **Conferência**. O último recibo do separador é cruzado com os registos atuais por identidade, endereço, título, data, preenchimento dos campos e presença de legenda. Um recibo ausente ou diferente pede verificação antes de nova tentativa. Se a publicação parar, usar o estado de cada artigo na página de publicação e verificar os registos antes de retomar.
6. Usar **Compor a viva** para as decisões de hierarquia. Depois, **Reler edição** e consultar **Página** para ver alterações de posição, título, versão, fotografia, composição da direita, Últimas e barra. Antes da primeira confirmação a referência da grelha é a primeira leitura no mesmo separador.
7. Em **Artigos**, selecionar os publicados em conjunto ou individualmente. **Conferir jornada** lê, a pedido, o HTML da jornada e dos artigos escolhidos, até 30. A prova compara as chamadas de abertura e zonas, o destino único da direita, os cinco destaques, os cartões e microfones. Nos artigos, confronta o título e a data, verifica a presença dos campos e compara as referências das fotografias quando existem nas chamadas. Não executa scripts da página pública nem pede os ficheiros de imagem, emblemas ou anúncios. A prova não confirma o conteúdo visual da fotografia, a sua disponibilidade física nem a veracidade do texto. Durante um direto a ordem pública pode divergir da composição guardada.
8. **Guardar relatório** produz em memória uma nota Markdown para o caderno. **Concluir revisão** pede confirmação e só então avança a referência partilhada da jornada. Filtros de pesquisa não limitam o intervalo confirmado. A confirmação não publica, não altera a histórica e não agenda tarefas.

## Revisão da direção

O comando geral "Atualiza" inclui dois momentos. A proposta em `/admin/editorial/redacao-automatica/mesa/abordagens` antecede a escrita. Em cada linha, separar o facto verificado do enfoque proposto. Para colar várias, usar `assunto | facto | abordagem` e, numa revisão, acrescentar ` | UUID do artigo`. Conservar os critérios, factos, fontes e registo dos intervenientes. Não aplicar esta espera às tarefas autónomas de jogos ou conferências. O botão guarda a decisão na Mesa. Se o chat já tiver terminado, a direção sinaliza a conclusão na conversa.

Depois de publicar e conferir, confirmar a revisão da edição. Abre o **Mapa da viva** em `/admin/editorial/redacao-automatica/mesa/mapa`. Copiar a ligação privada desta edição para a resposta no chat. Mostra o lugar atual das peças assinaladas no fecho e as alterações na distribuição. Se a edição já tiver mudado, abrir o mapa atual.

Arrastar ou selecionar origem e destino. Na mesma zona há troca direta. Entre zonas, a peça substituída vai para **Passagem** e fica selecionada. A seta coloca a zona em primeiro. As cinco chamadas de texto apontam para artigos que podem continuar na sua zona. **Rever trocas** mostra as diferenças e os lugares por preencher. Só **Publicar trocas** altera a distribuição. Uma mudança concorrente exige nova leitura. Conferir o último recibo da direção antes da edição seguinte. Conservar as decisões manuais enquanto a fase do jogo e a atualidade o permitirem.

## Destaques na hora

Na abertura da viva, o título e o filete por baixo enquadram a lista e o retrato. Em **Compor a direita**, trabalha uma única notícia. Podes usar a entrada ou distribuir o texto por duas ou três frases da própria peça. A foto sobe apenas o necessário, mantendo uma folga abaixo do traço. A edição da chamada preserva o artigo original.

Em **Cinco destaques**, escolhe e ordena as outras notícias. Uma peça que esteve associada à direita pode agora entrar na lista, desde que esteja publicada e disponível. A própria notícia do retrato e as restantes peças da abertura continuam excluídas para evitar repetições. Os vídeos de golos ocupam temporariamente os primeiros lugares. A seleção da redação recupera o espaço à medida que esses vídeos saem.

## Limites e recuperação

- A consulta usa as fontes disponíveis. A vista avisa quando a Agenda está inativa, mostra o último sucesso conhecido e identifica canais com falha. Uma fonte sem recolha recente pode exigir consulta direta pela redação. A Agenda conserva 72 horas. Não há recolha externa nova ao abrir esta vista.
- Cada intervalo avança por ordem cronológica até 250 registos novos, incluindo todos os empates na hora de corte e a sobreposição. Havendo mais resultados, aparece a opção de rever o intervalo seguinte. Os artigos da jornada e a grelha são lidos no seu estado atual.
- O ponto de retoma termina na leitura apresentada. Entradas posteriores ficam para a revisão seguinte. Se a jornada, as versões ou a composição mudarem, uma confirmação desatualizada falha. Reler e comparar antes de repetir. Uma leitura expira ao fim de 24 horas.
- As referências partilhadas guardam uma composição por jornada. Os recibos locais dependem do armazenamento do separador. Na sua ausência, selecionar as peças em **Artigos**. A indisponibilidade desse armazenamento nunca repete uma publicação.
- O microfone de cada jogo com conferência publicada mantém-se com os onzes, no direto, ao intervalo e nos descontos. Uma peça abre diretamente. Duas peças dão a escolher o treinador. O estado final confirmado retira o microfone desse jogo e dá lugar a Resumo e Crónica quando disponíveis. As ligações ficam preservadas. Jogos adiados ou cancelados ficam sem microfone.

## Integração e testes locais

Aplicar a migração `20261227164008_mesa_edicao.sql` e a migração `20261229110000_newsroom_direction_and_live_map.sql` antes de ativar a nova versão da aplicação. As funções são reservadas ao serviço do servidor. O acesso às páginas e às rotas depende da sessão administrativa existente e a confirmação exige a mesma origem. A primeira migração substitui a função da barra em uso. A segunda acrescenta as fichas e recibos privados, sem reescrever a página. Por isso, a sua aplicação já tem efeito público. A versão anterior da aplicação pode continuar a ler a base migrada. Em caso de recuo do código, a correção da barra mantém-se.

A nova leitura de posições das Últimas devolve apenas as referências dos artigos pedidos e a próxima posição disponível por jornada. A publicação individual e a publicação em lote usam a mesma função. O cálculo da posição não constitui uma reserva contra escritas simultâneas.

A partir da raiz do repositório, com as dependências do projeto instaladas, os ensaios principais são os seguintes.

```sh
node --import tsx --test lib/redacao-automatica/mesa-mapa.test.ts lib/redacao-automatica/mesa-edicao*test.* lib/redacao-automatica/editorial-batch*test.* lib/editorial-matchday-news-flow-runtime.test.ts
NEXT_TELEMETRY_DISABLED=1 npm run build
```

O ensaio SQL usa uma instância efémera de PostgreSQL em memória. Disponibilizar `@electric-sql/pglite` 0.6.4 ao script em ambiente de teste. A dependência não é necessária na aplicação. O script pode ser copiado para uma pasta com essa dependência e executado a partir da raiz do repositório. Lê as definições de tabelas do projeto e usa dados sintéticos, sem serviços externos, autenticação real ou armazenamento de imagens.

```sh
node scripts/test-mesa-edicao-sql.mjs
```

O ficheiro SQL de ensaio exige o ambiente isolado criado pelo script e termina com reversão da transação. Não faz parte das migrações.
