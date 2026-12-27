# Ficha de responsabilidade

Em **Artigos**, abre uma peça e expande **Ficha de responsabilidade**. A consulta é privada, com horas de Lisboa. Abrir o editor não carrega o histórico. A primeira abertura pede 20 operações, com paginação por identificador e atualização a pedido.

## Registar uma intervenção

Antes de gravar, abre **Identificar intervenientes e justificar alterações**. Indica apenas as etapas conhecidas, o nome da pessoa ou tarefa e o modelo, quando disponível. Acrescenta uma referência curta da fonte ou execução. Numa correção, identifica o interveniente e o motivo. Mantém credenciais e dados pessoais alheios à peça fora destes campos. A assinatura pública é independente.

As declarações de um lote aplicam-se a cada peça gravada. Se os intervenientes variarem, separa as peças em lotes. Quando só houver uma fonte para o texto, identifica a fonte no campo de referência e quem escreveu na etapa de redação.

| Etapa | Informação apresentada |
| --- | --- |
| Deteção | Primeira identificação registada. Nas fontes do plano, a hora de deteção na Mesa refere-se à fonte. |
| Recolha de fontes | Último registo e, quando há um plano associado, método e hora de extração das fontes. |
| Redação inicial | Primeiro texto guardado. Um recibo de geração interna identifica fornecedor e modelo. Uma reescrita posterior é uma alteração. |
| Revisão | Última revisão declarada. É possível registar uma revisão sem alterar o texto. |
| Publicação | Última passagem efetiva ao estado publicado. A sessão do editor identifica o tipo de acesso. |
| Alterações e correções | Última alteração e histórico com motivo, campos e excertos, quando disponíveis. |

**Confirmado pelo sistema** designa uma operação reconhecida pela rotina de gravação ou pelo registo interno de geração. **Declarado** atribui a informação a quem preencheu a ficha, incluindo uma tarefa automática. **Recibo** documenta uma operação anterior com comprovativo identificado. As horas das declarações correspondem ao registo. Uma atribuição em falta fica como **Não identificado**. A assinatura, o acesso e a publicação, por si sós, não identificam quem escreveu. Um texto alterado depois da geração fica assinalado.

## Integração

O formulário nativo usa `responsibility_<etapa>`, com sufixos opcionais `_name` e `_model`, mais `responsibility_reference` e `responsibility_reason`. O lote envia `responsibility` separado do artigo. As etapas são `detection`, `collection`, `writing`, `review`, `publication` e `correction`. Os códigos dos intervenientes constam de `lib/editorial-responsibility.ts`. Só se declara uma tarefa agendada quando ela executou essa etapa. Identificar o dot exige evidência da participação do dot.

O servidor cria a referência do pedido e envia os metadados na própria gravação. O gatilho de `editorial_articles` guarda a operação na mesma transação. As alterações de texto conservam até 180 caracteres de cada lado da primeira diferença. O histórico não é uma cópia integral de versões. A remoção definitiva do artigo remove a respetiva ficha. Alterações apenas à hora técnica de atualização são ignoradas.

A consulta passa pela sessão administrativa e por uma única chamada a `editorial_responsibility_v1`. O esquema privado impede a leitura direta pela aplicação e pelos leitores. A instalação da migração precede a disponibilização do editor. Não reconstrói o passado pela assinatura nem por coincidências de horário. Em caso de recuo do editor, manter os registos e o gatilho para preservar o histórico.

## Validação local

Executar `node --import tsx --test lib/editorial-responsibility.test.mjs lib/redacao-automatica/editorial-batch-images-routes.test.mjs`. A verificação `supabase/sql/editorial-responsibility-local-test.sql` requer uma base isolada com a migração aplicada e o parâmetro de sessão `jornada.test_database` igual a `isolated`. A transação de teste termina com rollback.
