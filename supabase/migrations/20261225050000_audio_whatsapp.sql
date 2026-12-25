-- Áudio no WhatsApp: transcrição/síntese nativas, voz por agente e retenção.

alter table public.conversation_messages
  add column if not exists audio_duration_s integer,
  add column if not exists transcription_status text not null default 'nao_aplicavel'
    check (transcription_status in ('pendente', 'transcrevendo', 'pronta', 'falhou', 'nao_aplicavel')),
  add column if not exists transcription_confidence numeric(4,3);

alter table public.ai_agents
  add column if not exists voice_enabled boolean not null default true,
  add column if not exists voice_reply_mode text not null default 'espelhar'
    check (voice_reply_mode in ('espelhar', 'texto', 'audio')),
  add column if not exists voice_name text,
  add column if not exists voice_speed numeric(3,2) not null default 1.0
    check (voice_speed between 0.5 and 2.0);

alter table public.platform_settings
  add column if not exists transcription_provider text not null default 'openrouter',
  add column if not exists transcription_model text not null default 'openai/whisper-large-v3',
  add column if not exists transcription_cost_per_min_usd numeric(10,6) not null default 0.006,
  add column if not exists tts_provider text not null default 'openrouter',
  add column if not exists tts_model text not null default 'openai/gpt-4o-mini-tts',
  add column if not exists tts_cost_per_min_usd numeric(10,6) not null default 0.015,
  add column if not exists voice_catalog jsonb not null default '[
    {"id":"feminina-calma","rotulo":"Feminina calma","provider_voice":"nova","idioma":"pt-BR"},
    {"id":"feminina-clara","rotulo":"Feminina clara","provider_voice":"shimmer","idioma":"pt-BR"},
    {"id":"masculina-natural","rotulo":"Masculina natural","provider_voice":"onyx","idioma":"pt-BR"},
    {"id":"neutra","rotulo":"Neutra","provider_voice":"alloy","idioma":"pt-BR"}
  ]'::jsonb;

-- Bucket privado de áudios do WhatsApp: {workspace_id}/{conversation_id}/{message_id}.ogg|mp3
insert into storage.buckets (id, name, public)
values ('whatsapp-audio', 'whatsapp-audio', false)
on conflict (id) do update set public = false;

drop policy if exists "workspace le whatsapp-audio" on storage.objects;
create policy "workspace le whatsapp-audio" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'whatsapp-audio'
    and (storage.foldername(name))[1] = public.workspace_do_usuario()::text
  );
