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
