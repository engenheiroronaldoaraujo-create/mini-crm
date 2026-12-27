# Voz — Asterisk + AudioSocket + Gemini Live (F5)

Status: **ligações receptivas e ativas funcionando**, com registro completo no CRM
(`call_records`, transcrição, gravação no Storage, resumo/qualificação no lead e
agendamento no calendário).

## Componentes

- `uana-asterisk` — Asterisk 20 em `network_mode: host`, registrado no tronco SobreIP.
  - Registro verificado: `sobreip-reg` → `Registered`.
  - Dialplan `uana-in`: atende, registra metadados no serviço de voz e abre
    `AudioSocket(uuid,127.0.0.1:9090)`.
  - Dialplan `uana-out`: chamadas manuais de saída.
  - Spool de chamadas ativas montado em `/root/uana/asterisk/outgoing`.
  - Portas liberadas no UFW: `5060/udp` e `10000:10100/udp`.
- `uana-voice` — serviço Node:
  - `:9090` — AudioSocket (recebe PCM 8 kHz, envia áudio de volta em blocos de 20 ms).
  - `:9091` — API interna de metadados e disparo de ligação ativa.
  - `127.0.0.1:9090` e `127.0.0.1:9091` no host; **não expor publicamente**.
  - O domínio `https://voice.212.47.78.236.nip.io` é publicado pelo Caddy e só deve
    ser usado pela API autenticada do CRM.
  - Grava WAV **estéreo** + JSON em `/data/recordings` e envia o WAV ao bucket
    privado `recordings/<workspace_id>/<call_id>.wav`.
    Canal esquerdo = cliente; canal direito = IA.
  - Mantém a metadata da chamada por 10 min após o término para tolerar uma
    eventual segunda conexão do Asterisk com o mesmo UUID.

## Fluxo de ligação ativa (CRM → lead)

1. No funil ou no card do lead, o usuário clica em **Ligar com IA**.
2. `POST /api/voice/outreach` (Vercel) autentica o usuário, valida o papel e envia
   `POST https://voice.212.47.78.236.nip.io/call` com `Authorization: Bearer $VOICE_API_TOKEN`.
3. As ligações entram em uma **fila sequencial** no serviço de voz: apenas uma
   é enviada ao Asterisk por vez. A próxima só é liberada quando a atual termina,
   falha ou fica 50 s sem atendimento (`VOICE_CALL_TIMEOUT_MS`). O endpoint
   `/health` mostra `queued` e `active`.
4. O serviço de voz grava um call file em `/var/spool/asterisk/outgoing` com:
   - `Channel: PJSIP/<DDD+número>@sobreip-endpoint`
   - `Application: AudioSocket(<call_id>,127.0.0.1:9090)`
5. O Asterisk disca pelo tronco SobreIP. A SoBreIP aceita o formato **nacional**
   (`15996575288`), sem o código `55`; o serviço remove `55`/`0` antes de discar.
6. Ao atender, o Asterisk envia o frame UUID ao AudioSocket. O serviço busca a
   metadata da chamada (lead, workspace, nome, empresa), monta o prompt com os
   horários disponíveis e conecta no Gemini Live.
7. A Sofia inicia a conversa sozinha (`sendClientContent` após o `onopen`).
8. Ao encerrar, o serviço:
   - salva o WAV local e envia a gravação ao bucket `recordings`;
   - cria `call_records` com duração, direção, telefone, resultado e custo;
   - grava `call_transcriptions` (cliente/agente);
   - analisa a transcrição com Gemini `gemini-3.1-flash-lite` e extrai
     `resumo`, `dados` e eventual `agendamento`;
   - atualiza `leads.ai_summary`, `leads.ai_data`, `leads.ai_next_action` e
     `leads.ai_contacted_at`; move `new` → `contacted` quando aplicável;
   - cria `appointments` quando o lead confirmou um horário disponível;
   - insere `interactions` (tipo `call`) e `usage_records` (`recurso = voz_live`).

## Escuta inicial, eco e URA

- Em ligações ativas a IA **não fala no primeiro instante**. Há uma janela de
  escuta (`VOICE_LISTEN_MS`, padrão 5 s) para identificar URA/menu, gravação ou
  uma pessoa.
- Fala curta seguida de pausa (até ~3,2 s) libera a abertura como pessoa; fala
  contínua por mais de ~3,5 s ou termos de menu marcam URA.
- URA é detectada por termos do menu na transcrição e por fala contínua. Nesse
  modo a IA fica **muda**, envia a instrução de navegação e usa `enviar_dtmf`.
  Se não houver atendente humano em `VOICE_URA_FALLBACK_MS` (60 s), encerra.
- Quando uma pessoa atende, a IA só então faz a abertura: pergunta com quem fala
  e confirma a empresa antes do pitch.
- Enquanto a IA está falando, o áudio de entrada não é enviado ao Gemini. Isso
  evita que ela ouça o próprio eco e repita a saudação.
- Abertura testada: `Alô, boa tarde. Com quem eu falo?` — uma única vez.
- Teste com gravação real de URA: IA permaneceu muda, detectou o menu da
  TeleAlarme e enviou o DTMF `2`.
- Teste com fala curta (“Ouvidoria …, boa tarde”): a IA liberou a fala ~1,6 s
  após conectar, sem ficar muda.

## URA, setores e contato do responsável

- `enviar_dtmf` — a Sofia envia dígitos via **AMI `PlayDTMF`** para navegar em
  URA/atendimento eletrônico. O Asterisk 20 rejeita o frame `0x03` vindo do
  servidor AudioSocket e derruba a chamada; por isso o DTMF não usa mais a
  AudioSocket. O prompt orienta priorizar Comercial, Diretoria, Administrativo,
  Operações/Manutenção/Gestão e tentar `0` quando não houver opção clara.
  - AMI em `/root/uana/asterisk/etc/manager.conf`: usuário `voice`, bind
    `0.0.0.0:5038`, ACL restrita a `127.0.0.1` e `172.19.0.0/16`.
  - O serviço lista `CoreShowChannels`, localiza o canal pela UUID em
    `ApplicationData` e envia `Action: PlayDTMF`.
- `salvar_contato_responsavel` — quando quem atende não é o responsável, a Sofia
  coleta nome, telefone, cargo/setor e grava em `leads`:
  `contact_name`, `contact_phone`, `contact_role`, `contact_sector`,
  `contact_notes`, `contact_saved_at`, além de uma interação no histórico e
  `ai_next_action`.
- Esses dados aparecem no card do lead e na seção **Contato do responsável** do
  painel de detalhes.

## Endpoints do serviço de voz

| Método | Rota | Uso |
|---|---|---|
| `GET` | `/health` | Healthcheck (modelo de voz e de texto). |
| `GET` | `/register?uuid=&telefone=&lead_id=&workspace_id=&nome=&empresa=&direcao=` | Metadados da chamada; usado pelo dialplan e antes de ligações ativas. |
| `POST` | `/call` | Enfileira ligação ativa. Exige `Authorization: Bearer $VOICE_API_TOKEN`. Body: `{telefone, lead_id, workspace_id, nome, empresa}`. |

## Variáveis

`/root/uana/secrets/voice.env` (chmod 600):

```env
GEMINI_API_KEY=...
VOICE_MODEL=gemini-3.8-live
GEMINI_TEXT_MODEL=gemini-3.1-flash-lite
VOICE_PORT=9090
CALL_META_PORT=9091
RECORDINGS_DIR=/data/recordings
OUTGOING_DIR=/var/spool/asterisk/outgoing
SIP_ENDPOINT=sobreip-endpoint
ASTERISK_AMI_HOST=172.19.0.1
ASTERISK_AMI_PORT=5038
ASTERISK_AMI_USER=voice
ASTERISK_AMI_SECRET=...
VOICE_API_TOKEN=...
FLUANA_APP_URL=https://fluana.com.br
SUPABASE_URL=https://wfcuwrceyrxygdxjpvwj.supabase.co
SUPABASE_SERVICE_KEY=...
UANA_WORKSPACE_ID=<id-do-workspace-principal>
VOICE_NAME=Charon
VOICE_PREBUFFER_MS=320
VOICE_BARGEIN_RMS=3000
VOICE_BARGEIN_FRAMES=3
```

Vercel (produção/preview/development):

- `VOICE_API_URL=https://voice.212.47.78.236.nip.io`
- `VOICE_API_TOKEN=<mesmo token do voice.env>`

## Modelo e SDK

**Modelo correto:** `gemini-3.8-live`. O SDK exige
`httpOptions.apiVersion = "v1beta"` explícito para WebSocket; sem isso o
`live.connect` retorna 404 mesmo com a chave válida.

## Cuidados

- O frame UUID é obrigatório: conexões sem UUID são encerradas em 3 s para evitar
  que scanners na porta 9090 acionem o Gemini.
- O call file é criado em `outgoing/.staging` e só depois movido para
  `outgoing/*.call`. O usuário do Asterisk (`uid 1000`) precisa ser dono do
  diretório e dos arquivos; sem isso ele não remove o call file e a mesma chamada
  pode ser disparada duas vezes. O serviço ajusta dono/permissões e remove
  arquivos antigos após 2 min.
- A SoBreIP retorna `404 Not Found` se o número for discado com `55`; use o formato
  nacional.
- A gravação é privada; o CRM gera URL assinada por workspace em
  `/api/voice/recording?callId=...`.

## Pendências

- Transferência de chamada ao vivo para humano: **implementada** via AMI Bridge (callback, extensão SIP e WebRTC — ver seção abaixo).
- Discagem em lote com controle de concorrência por tronco: **implementada** como campanhas power-assistidas com fila persistente (`call_campaigns`/`call_campaign_leads` + RPC `claim_next_call_job`).
- Rotacionar credenciais SIP/Gemini expostas em chat.

## Telefonia SIP padrão e discador power-assistido

- Cada workspace configura o próprio tronco em **Configurações → Telefonia SIP** (`workspace_telephony_configs`, senha criptografada). Campos padrão PJSIP: host, porta, transporte (UDP/TCP/TLS), usuário/autenticação, caller ID, DID, codecs, DTMF e regra de discagem.
- O `servico-voz` sincroniza os endpoints para `${ASTERISK_PJSIP_DIR}/ws-<workspace>.conf`, recarrega o `res_pjsip` via AMI e registra o status em `registration_status`. Sem `ASTERISK_PJSIP_DIR`, usa o endpoint global legado `SIP_ENDPOINT`.
- Campanhas (`/ligacoes` → Discador) disca um lead por vez por padrão (`concurrency` configurável), respeita janela de horário/fuso, opt-out global, tentativas com backoff (30 min → 2 h → 1 dia) e pode ser pausada/retomada/cancelada.
- Toda tentativa nasce como `call_records` (`queued/dialing/answered/completed/…`) com `agent_id`, `campaign_id`, caller ID, tronco e custos separados (`telecom_cost_usd`, `ai_cost_usd`); eventos técnicos em `call_events`.

## Transferência ao vivo para humano

Destinos em Configurações → Destinos de transferência (`transfer_targets`), por prioridade:

| Tipo | Como funciona |
|---|---|
| `callback` | Origina para o celular do consultor pelo tronco do workspace e faz bridge com o cliente |
| `extensao` | Origina para `PJSIP/<ramal>@<endpoint>` (PABX do cliente ou endpoint interno) |
| `webrtc` | Origina para o endpoint WebRTC do consultor; o softphone no CRM (`/ligacoes`) toca e atende no navegador (requer `NEXT_PUBLIC_SIP_WS_URL`/`NEXT_PUBLIC_SIP_DOMAIN` e transporte WSS — ver `infra/asterisk/`) |

A IA usa a ferramenta `transferir_humano`; sucesso encerra a sessão de IA e marca a chamada como `transferred`. Falha de atendimento do consultor destrói a bridge e devolve erro para a IA seguir/reagendar. O endpoint interno `POST /transfer` (token do serviço) permite o mesmo fluxo pelo CRM.
