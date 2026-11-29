# Plano de melhorias: consumo, mídia e continuidade do Supabase

**Status:** proposto, sem aplicação técnica  
**Escopo:** reduzir Cached Egress, proteger a disponibilidade do plano Free e preparar backup/contingência do banco.  
**Fora de escopo inicial:** migração completa de Supabase, troca do player HTML5 Video, conexão com Neon ou alteração automática de dados.

## 1. Objetivo

Reduzir o consumo futuro de tráfego do Supabase sem comprometer a exibição do telão, as páginas públicas, a administração ou a contagem de exibições.

O problema prioritário é o **Cached Egress**, que representa tráfego de saída servido por cache-hit. Conforme a descrição do painel do Supabase, ele pode incluir **API, Storage e Edge Functions**. Assim, imagens e vídeos são uma hipótese importante, mas não exclusiva: respostas públicas de API em cache e funções de borda também precisam ser investigadas antes de concluir a origem do pico.

## 2. Situação atual

### 2.1 Uso observado

| Indicador informado | Valor |
|---|---:|
| Plano | Free |
| Cached Egress incluído | 5 GB/ciclo |
| Cached Egress observado | 9,27 GB |
| Excesso | 4,27 GB |
| Database Size | aproximadamente 0,03 GB / 0,5 GB |
| Outbound Egress | aproximadamente 0,15 GB / 5 GB |
| Pico em 28/11/2026 | aproximadamente 6,9 GB |
| Consumo em 29/11/2026 | aproximadamente 1,4 GB |

O volume baixo de banco e de Outbound Egress, combinado com o pico concentrado de Cached Egress, torna entrega repetida de mídia uma hipótese forte, mas não conclusiva. O mesmo indicador também pode conter respostas de API cacheadas e tráfego de Edge Functions; os logs precisam separar as fontes antes de atribuir a causa.

### 2.2 Arquitetura atual de mídia

| Item | Estado atual |
|---|---|
| Bucket | `telao-online-midia` no Supabase Storage |
| Visibilidade | público |
| URL | URL pública direta do Storage |
| Nome de arquivo | UUID + nome sanitizado; cada upload gera caminho novo |
| Cache definido no upload | `31536000` segundos (um ano) |
| Limite final de imagem | 1 MB |
| Limite final de vídeo | 15 MB |
| Duração máxima de vídeo | 40 segundos |
| Reprodução | elemento HTML5 `<video>` |
| Pré-carga de imagens no telão | até as três próximas imagens |
| Cache offline | Service Worker e `localStorage` para dados/rotas da própria aplicação |

O uso de URLs imutáveis e TTL longo é correto: um arquivo substituído recebe nova URL e os navegadores podem reutilizar a versão existente. O Service Worker, porém, só intercepta a origem da aplicação; as URLs de `*.supabase.co` de mídia são externas e não passam por ele.

### 2.3 Fluxos atuais que merecem atenção

| Fluxo | Como funciona hoje | Risco de tráfego |
|---|---|---|
| Telão público | Reproduz um vídeo por vez com HTML5 Video | esperado; cada novo dispositivo pode transferir o vídeo |
| Cor de fundo do vídeo | Cria um vídeo oculto, aguarda `loadeddata`, desenha um frame em canvas | pode criar uma segunda leitura do mesmo vídeo por troca de anúncio |
| Preview em listas administrativas | `StaticMediaFrame` usa `preload="auto"`, busca o meio do vídeo e o converte em frame estático | alto, especialmente para muitos vídeos visíveis |
| Preview administrativo com cor de fundo | Combina `StaticMediaFrame` com cálculo de cor dominante | potencial de duas leituras paralelas do mesmo vídeo |
| Página pública da igreja | Recebe todos os patrocinadores ativos em um payload; renderiza apenas a página visível | aumenta resposta do banco; vídeos visíveis ainda podem ser pré-carregados |
| APIs públicas | Rotas Next chamam RPCs públicas do Supabase e devolvem JSON cacheável em alguns casos | possível Cached Egress de API, a confirmar em logs |
| Edge Functions | Nenhuma Edge Function foi encontrada neste repositório | menor probabilidade no código atual, mas o painel/logs devem confirmar que não há função implantada externamente |
| Atualização de telão | Endpoint de versão é `no-store`; produção remota usa ciclo de 5 min quando ativo e 10 s quando inativo | carga de API/banco, não causa direta de Cached Egress |
| Versão local não publicada | Há alteração pendente que reduz o intervalo ativo para 15 s | se publicada, amplia chamadas de API/RPC; não deve ser enviada sem medição |

## 3. Hipóteses e como confirmá-las

### Hipóteses a validar

1. **Storage/mídia:** transferências repetidas de vídeos, imagens, fundos ou prévias durante uso em múltiplos dispositivos, recargas, grades administrativas ou testes.
2. **API:** respostas cacheadas de endpoints/RPCs públicos, especialmente se uma rota devolveu uma lista ou payload maior que o necessário em alta frequência.
3. **Edge Functions:** tráfego de qualquer função publicada fora deste repositório ou de uma configuração externa.

Uma mídia de 15 MB transferida integralmente cerca de 470 vezes representa aproximadamente 6,9 GB; por isso Storage continua prioritário na investigação. O número real depende do tamanho dos objetos e de como cada navegador atende as requisições Range.

### Evidência que falta

Não há logs de tráfego do Supabase no repositório. Antes de mudar código, é necessário identificar os objetos e requests reais do pico.

### Procedimento de confirmação

1. No Dashboard do Supabase, abrir Usage e registrar a divisão por serviço disponível para 28 e 29/11/2026.
2. Em Logs, usar os templates de Storage Egress Requests e Storage Top Cache Misses.
3. Em Explorer/API Gateway, identificar os caminhos de API mais requisitados no mesmo intervalo.
4. Conferir a área de Edge Functions e seus logs para confirmar se houve invocação/tráfego no período.
5. Para Storage, agrupar por caminho do objeto, método, status HTTP, `cf-cache-status`, user agent e horário.
6. Listar os dez objetos mais solicitados e seus tamanhos no bucket; comparar com patrocinadores, fundos e logos ativos naquele dia.
7. Para API, comparar frequência, tamanho aproximado do payload e rota consumidora; priorizar payloads de listas e telão.
8. Repetir a análise para 29/11/2026 e para um dia normal.

### Resultado esperado

Uma tabela com a seguinte estrutura:

| Fonte/caminho | Serviço | Tipo | Tamanho/payload | Requests no dia | Cache status predominante | Origem funcional | Ação proposta |
|---|---|---|---:|---:|---|---|---|
| `.../video.mp4` | Storage | vídeo | — | — | HIT/MISS | telão ou preview | investigar/otimizar |
| `/rest/v1/rpc/...` ou equivalente | API | JSON | — | — | HIT/MISS | rota pública | reduzir frequência/payload, se confirmado |
| `nome-da-função` | Edge Function | resposta | — | — | HIT/MISS | função externa | investigar, se existir |

## 4. Plano de aplicação

As fases abaixo devem ser aplicadas uma de cada vez. Cada fase exige validação de uso antes de avançar.

### Fase 0 — Medição de base

**Objetivo:** parar de decidir apenas por hipótese.

**Como aplicar:**

1. Registrar a linha de base do painel Usage: Cached Egress, Outbound Egress, tamanho do Storage e MAU.
2. Registrar, por sete dias, os principais objetos do Storage, rotas de API e Edge Functions (se existirem).
3. Abrir DevTools > Network em três cenários: telão, página pública de igreja e lista administrativa.
4. Anotar requests de mídia e JSON: bytes transferidos, status, Range, cache headers e `cf-cache-status` quando exposto.
5. Testar uma abertura normal, um refresh, uma troca de patrocinador e uma navegação de volta à grade.

**Critério de saída:** identificar serviços e caminhos responsáveis por pelo menos 80% do tráfego observado no período.

**Não alterar ainda:** vídeo, cache, banco ou infraestrutura.

### Fase 1 — Reduzir prévias de vídeo

**Objetivo:** impedir que listas e cards baixem vídeo em volume semelhante à reprodução.

**Como aplicar, após autorização:**

1. Revisar `StaticMediaFrame` para que cards não usem `preload="auto"` por padrão.
2. Evitar seek automático até o meio de cada vídeo em listas; preferir poster/thumbnail.
3. Criar ou manter uma imagem de poster por vídeo, gerada no momento do upload ou fornecida pelo administrador.
4. Carregar uma prévia de vídeo apenas quando o card entrar na viewport, for expandido ou for explicitamente selecionado.
5. Impedir que a mesma tela carregue simultaneamente um player de preview e outro vídeo oculto para análise de cor.

**Arquivos candidatos:**

- `components/shared/static-media-frame.js`
- `components/sponsors/ad-manager-parts.js`
- `components/public/church-public-page.jsx`
- `components/public/advertiser-detail-page.jsx`

**Validação:**

- Abrir uma grade com vários vídeos.
- Verificar que cada card usa miniatura, não download de vídeo integral.
- Confirmar que a reprodução real no telão permanece normal.
- Comparar bytes transferidos antes/depois no DevTools.

**Reversão:** restaurar o comportamento de preview anterior se o poster falhar ou se a experiência administrativa ficar inviável.

### Fase 2 — Eliminar a carga auxiliar do player quando possível

**Objetivo:** evitar a segunda leitura de vídeo para calcular apenas uma cor de fundo.

**Como aplicar, após autorização:**

1. Definir uma cor de fundo no metadado do patrocinador ao salvar a mídia, ou usar uma cor neutra configurável.
2. Executar a extração de frame/cor somente no editor, nunca no telão público.
3. Se a extração continuar necessária, garantir que reutilize o mesmo elemento de vídeo já visível, sem criar um segundo `video` oculto.
4. Validar CORS e canvas para URLs de Storage antes de depender da leitura de pixels.

**Arquivo candidato:**

- `components/sponsors/telao-media.js`

**Validação:**

- Um vídeo exibido no telão deve gerar uma única cadeia de requests de mídia.
- O fundo continua visualmente aceitável para mídias em `contain`.
- Não alterar a política de loop ou a implementação HTML5 Video sem teste dedicado.

### Fase 3 — Política de orçamento de mídia

**Objetivo:** tornar picos previsíveis mesmo quando vários dispositivos assistem ao telão.

**Como aplicar, após autorização:**

1. Manter 15 MB como teto técnico inicial, mas definir alvo operacional menor para vídeos novos.
2. Recomendar MP4 H.264 ou WebM compatível, sem áudio, resolução proporcional ao telão e bitrate controlado.
3. Criar aviso administrativo para arquivo acima do orçamento recomendado.
4. Adicionar poster otimizado para vídeos.
5. Otimizar fundos do telão e imagens de capa/logo, preservando dimensões úteis.

**Orçamento inicial sugerido:**

| Tipo | Alvo recomendado | Limite técnico atual |
|---|---:|---:|
| Logo/capa | até 500 KB | 1 MB para imagem final |
| Fundo do telão | até 1 MB | 1 MB para imagem final |
| Imagem de patrocinador | até 500 KB–1 MB | 1 MB |
| Poster de vídeo | até 200 KB | novo artefato, a definir |
| Vídeo de patrocinador | 3–8 MB | 15 MB / 40 s |

**Validação:** medir tamanho dos novos uploads e carga inicial em uma TV/desktop e celular reais.

### Fase 4 — Ajustar payloads e polling

**Objetivo:** reduzir Database Egress, chamadas de RPC e chance de rate limit sem prejudicar sincronização.

**Como aplicar, após autorização:**

1. Preservar o endpoint leve de versão para detectar mudanças; não consultar a playlist completa em toda rotação.
2. Não publicar o intervalo ativo de 15 s sem justificar a necessidade e medir os efeitos.
3. Preferir atualização dirigida por evento/realtime ou por uma versão de baixo custo, com fallback periódico mais espaçado.
4. Separar o payload de grade pública do payload do telão e paginar patrocinadores quando a lista crescer.
5. Retornar somente campos exigidos em cada tela pública.
6. Atualizar a documentação que hoje descreve Realtime e tempos de cache que não correspondem integralmente ao código atual.

**Arquivos candidatos:**

- `components/sponsors/telao-player.js`
- `app/api/telao/[slug]/route.js`
- `app/api/telao/[slug]/version/route.js`
- `app/api/igreja/[slug]/route.js`
- `supabase/schema.sql`
- `docs/fluxo-publico-e-dados.md`
- `docs/cache-e-midia.md`

**Validação:**

- Alterar patrocinador ou configuração em ambiente de teste.
- Medir tempo até o telão refletir a alteração.
- Confirmar que a lista não fica desatualizada.
- Comparar número de requests de API/RPC por hora.

### Fase 5 — Observabilidade e prevenção

**Objetivo:** detectar anomalias antes de atingir a quota, separando Storage, API e Edge Functions.

**Como aplicar:**

1. Criar uma rotina semanal de consulta ao Usage e aos logs de Storage.
2. Configurar alertas disponíveis na plataforma para aumento de consumo.
3. Registrar, em operação, os principais caminhos de mídia, API e Edge Functions, com tamanho/payload quando disponível.
4. Manter uma planilha ou documento mensal com Cached Egress diário, objetos mais acessados e eventos realizados.
5. Definir investigação obrigatória quando Cached Egress diário ultrapassar 500 MB ou dobrar em relação à média dos sete dias anteriores.

**Indicadores a acompanhar:**

| Indicador | Sinal de alerta |
|---|---|
| Cached Egress/dia | acima de 500 MB ou 2× a média recente |
| Cached Egress por serviço | aumento de API, Storage ou Edge Functions sem evento conhecido |
| Arquivo individual | muitas requests ou transferência acima do esperado |
| Endpoint de API | alta frequência, payload grande ou cache-hit anormal |
| Edge Function | invocações ou resposta em bytes não esperadas |
| Tamanho de vídeo novo | acima de 8 MB recomendado |
| Requests por preview | mais de uma leitura de vídeo por card sem interação |
| Polling do telão | aumento não justificado de chamadas/hora |
| Taxa de erro do player | falhas de vídeo que causam retentativas |

### Fase 6 — Backup e contingência PostgreSQL

**Objetivo:** reduzir risco operacional sem substituir Supabase prematuramente.

**Como aplicar, após autorização:**

1. Automatizar ou formalizar backups lógicos separados de roles, schema e dados PostgreSQL.
2. Fazer backup separado dos objetos de `telao-online-midia`; o dump do banco não contém os arquivos do Storage.
3. Definir retenção, local seguro, criptografia e teste periódico de restore.
4. Documentar dependências específicas do Supabase: Auth, Storage, RLS/PostgREST, Realtime, políticas de Storage e segredos.
5. Em uma fase posterior, testar restore em Neon ou outro PostgreSQL isolado, sem mudar produção.

**Estado de compatibilidade com Neon:**

| Capacidade | Viabilidade | Observação |
|---|---|---|
| Backup lógico do banco | alta | banco é PostgreSQL e está pequeno |
| Restore em Neon | alta, com teste | funções, triggers, extensões e roles precisam de validação |
| Backup de Storage | separado | objetos não viajam no dump PostgreSQL |
| Trocar somente uma env var | não viável | frontend usa Auth, RPC, Storage e consultas Supabase diretamente |
| Failover real | projeto futuro | requer backend/adaptadores e retirada gradual de acesso direto do navegador |

## 5. Ordem de prioridade

1. Medir o pico por serviço — Storage, API e Edge Functions — e identificar os caminhos responsáveis.
2. Corrigir prévias de vídeo e a duplicação de leituras auxiliares.
3. Definir orçamento e poster para novas mídias.
4. Revisar polling e payloads públicos.
5. Implantar observabilidade operacional.
6. Formalizar backup de banco e Storage.
7. Avaliar R2 para mídia pública e Neon para contingência somente com dados de uso e testes de restore.

## 6. Critérios de sucesso

| Meta | Critério mensurável |
|---|---|
| Quota Free | Cached Egress abaixo de 5 GB por ciclo normal |
| Pico diário | nenhum pico sem serviço, caminho e origem funcional identificados em até um dia útil |
| Preview | cards não iniciam download integral de todos os vídeos visíveis |
| Telão | reprodução HTML5 continua automática, em loop e sem regressão visual |
| Cache | URLs imutáveis mantêm TTL longo sem servir mídia antiga após troca |
| Banco | chamadas de versão/payload têm frequência justificada e monitorada |
| Continuidade | backup de banco e mídia testado em restore separado |

## 7. Checklist antes de cada deploy relacionado a mídia

- [ ] O arquivo novo respeita o orçamento de tamanho.
- [ ] A URL do objeto é imutável e não sobrescreve arquivo existente.
- [ ] O `Cache-Control` do objeto foi conferido com uma requisição `GET`/Range.
- [ ] A tela de preview não usa `preload="auto"` para listas extensas.
- [ ] Há teste em desktop, celular e no dispositivo do telão.
- [ ] Foram medidos requests e bytes transferidos no DevTools.
- [ ] A alteração não reduz a segurança do bucket nem expõe arquivos privados.
- [ ] Existe estratégia de reversão.

## 8. Decisão de infraestrutura futura

Cloudflare R2 é uma alternativa plausível para diminuir a dependência do Cached Egress do Supabase para **mídia**, porque a aplicação já usa URLs públicas imutáveis. Contudo, ele não reduz Cached Egress eventualmente originado em API ou Edge Functions. Só deve ser iniciado depois da Fase 0 e das correções de preview: trocar o provedor sem eliminar downloads duplicados transfere o problema de custo, mas não resolve desperdício de banda.

Neon deve ser tratado inicialmente como destino de backup/restore validado, não como failover imediato. A prioridade é construir capacidade de recuperação antes de adaptar o backend para múltiplos provedores PostgreSQL.
