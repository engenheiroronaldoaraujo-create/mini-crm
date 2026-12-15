# Voz — Asterisk + AudioSocket + Gemini Live (F5)

Status: **infraestrutura no ar e áudio Gemini validado** (falta teste de chamada atendida).

## Componentes

- `uana-asterisk` — Asterisk 20 em `network_mode: host`, registrado no tronco SobreIP.
  - Registro verificado: `sobreip-reg` → `Registered`.
  - Dialplan `uana-in`: atende, abre `AudioSocket(uuid,127.0.0.1:9090)`.
  - Portas liberadas no UFW: `5060/udp` e `10000:10100/udp`.
- `uana-voice` — serviço Node em `:9090`:
  - Recebe PCM 8 kHz do Asterisk (AudioSocket tipo `0x10`).
  - Reamostra 8k→16k e envia ao Gemini Live.
  - Recebe áudio 24k, reamostra para 8k e devolve em blocos de 20 ms.
  - Barge-in local por RMS + `interrupted` do Gemini.
  - Grava WAV + transcrição em `/data/recordings` (volume `uana-voz_voice_data`).

## Configuração

Segredos (chmod 600, fora do repo):

- `/root/uana/secrets/sip.env` — host/porta/usuário/senha/DID SobreIP
- `/root/uana/secrets/voice.env` — `GEMINI_API_KEY`, `VOICE_MODEL`, `VOICE_PORT`

**Modelo correto:** `gemini-3.8-live` (o nome `gemini-live-2.5-flash-native-audio`
não existe neste projeto). O SDK exige também `httpOptions.apiVersion = "v1beta"`
explícito para WebSocket — sem isso o `live.connect` retorna 404 mesmo com a chave válida.

Validado com áudio: `OPEN gemini-3.8-live` → transcrição "Olá, teste de voz." →
vários blocos `inlineData` de áudio 24 kHz → `TURN_COMPLETE`.


## Pendências

- Chamadas **ativas** (originate via AMI/ARI) ainda não implementadas.
- Transferência de chamada para humano.
- Vínculo da gravação/transcrição ao `call_records`/`lead` (hoje fica no volume).
- Rotacionar credenciais SIP/Gemini expostas em chat.
