## Utilização responsável dos recursos de produção

- Privilegiar a inspeção do código, os testes locais e os dados simulados.
- Não consultar o Supabase remoto quando a informação necessária pode ser obtida localmente.
- Não utilizar recursos de produção em testes estéticos, funcionais ou de regressão quando exista uma alternativa local equivalente.
- Evitar carregamentos repetidos de imagens, emblemas e publicidade nas pré-visualizações da Vercel.
- Reservar as validações remotas para situações em que sejam tecnicamente indispensáveis.
- Quando necessário, agrupar consultas remotas, limitar os dados devolvidos e reutilizar os resultados.
- Não comprometer o rigor da validação nem a qualidade do produto para reduzir artificialmente o consumo.
- Identificar no relatório final as operações remotas efetuadas e a respetiva justificação. Caso não tenham sido efetuadas, indicar zero operações remotas.

Esta regra é permanente, independentemente da quota disponível ou do plano contratado.

## Consulta de registos remotos do Supabase (Log Query)

Esta regra é permanente e aplica-se a todos os agentes da Jornada.pt, incluindo os que executam tarefas delegadas ou agendadas, independentemente do plano, da quota disponível ou da ferramenta utilizada.

- Privilegiar a inspeção do código, os registos já disponíveis e os testes locais com dados simulados. Consultar os logs remotos do Supabase apenas quando forem indispensáveis ao diagnóstico.
- Reutilizar os resultados já obtidos. Não repetir uma consulta se os resultados disponíveis já responderem à questão. Ao delegar, transmitir esta regra e as conclusões relevantes.
- Limitar cada consulta ao projeto em causa e ao menor intervalo de tempo necessário. Aplicar os filtros relevantes na própria consulta, antes da leitura dos dados.
- Não configurar nem executar monitorização periódica dos logs remotos, incluindo consultas automáticas repetidas, sem autorização expressa do utilizador.
