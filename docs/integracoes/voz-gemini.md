# Voz — Asterisk + AudioSocket + Gemini Live (F5)

Status: **infraestrutura no ar**, áudio bloqueado até habilitar o Gemini Live (plano pago).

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

## Bloqueio atual

O Gemini Live retorna **404** com a chave atual:

```
Live connection failed before setup completed: Unexpected server response: 404
```

A mesma chave funciona em `generateContent`, mas o `models.list` não expõe nenhum
modelo com `bidiGenerateContent`. Na prática: **o projeto está sem o plano pago
(Tier 1)**, e o Live API exige billing habilitado.

### Para destravar

1. Google AI Studio → **Settings → Billing** → ativar faturamento (Tier 1).
2. Confirmar que a chave usada é do mesmo projeto.
3. Verificar se `models.list` passa a mostrar `gemini-live-2.5-flash-native-audio`.
4. Ajustar `VOICE_MODEL` em `voice.env` se necessário e reiniciar `uana-voice`.
5. Ligar para o DID `(51) 5123-4700` e validar a conversa.

## Pendências

- Chamadas **ativas** (originate via AMI/ARI) ainda não implementadas.
- Transferência de chamada para humano.
- Vínculo da gravação/transcrição ao `call_records`/`lead` (hoje fica no volume).
- Rotacionar credenciais SIP/Gemini expostas em chat.
