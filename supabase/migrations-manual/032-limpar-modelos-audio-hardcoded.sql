-- Remove IDs de modelo de áudio fixos no schema/valor atual que não existem
-- mais no OpenRouter. A configuração passa a ser feita em /plataforma → Integrações.

alter table public.platform_settings
  alter column transcription_model set default '',
  alter column tts_model set default '';

update public.platform_settings
set transcription_model = case
      when transcription_model in (
        'openai/whisper-large-v3',
        'openai/whisper-large-v3-turbo'
      ) then ''
      else transcription_model
    end,
    tts_model = case
      when tts_model = 'openai/gpt-4o-mini-tts' then ''
      else tts_model
    end;
