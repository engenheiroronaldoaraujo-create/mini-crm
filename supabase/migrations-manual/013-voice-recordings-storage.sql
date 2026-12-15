-- F5 — bucket privado de gravações de voz e leitura por workspace.
-- Os arquivos ficam em recordings/<workspace_id>/<call_id>.wav.

insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', false)
on conflict (id) do update set public = false;

drop policy if exists "workspace le recordings" on storage.objects;
create policy "workspace le recordings" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'recordings'
    and (storage.foldername(name))[1] = public.workspace_do_usuario()::text
  );
