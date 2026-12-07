-- Guarda como cada exercício estava montado (séries, reps, RIR e descanso) quando o admin o tira da planilha de um aluno.
-- Ao colocar o mesmo exercício de novo, o app usa essa configuração em vez do padrão.
-- Rode uma vez no SQL Editor do Supabase, depois da 010.
-- As cargas e reps feitas pelo aluno não dependem disto: elas já ficam em registros_series, ligadas ao nome do exercício.

create table public.configuracoes_exercicio (
  user_id uuid not null references auth.users (id) on delete cascade,
  exercicio text not null check (char_length(exercicio) between 1 and 100),
  series smallint not null check (series between 1 and 99),
  repeticoes text not null check (repeticoes ~ '^[0-9]{1,2}(-[0-9]{1,2})?$'),
  rir text check (rir ~ '^[0-9]{1,2}(-[0-9]{1,2}){0,98}$'),
  descanso smallint check (descanso between 0 and 900),
  guardado_em timestamptz not null default now(),
  primary key (user_id, exercicio)
);

-- Só o admin monta planilhas, então só ele lê esta tabela. Quem grava é o gatilho abaixo.
revoke all on table public.configuracoes_exercicio from anon, authenticated;
grant select on table public.configuracoes_exercicio to authenticated;
alter table public.configuracoes_exercicio enable row level security;

create policy "Admin vê as configurações guardadas"
on public.configuracoes_exercicio for select
to authenticated
using ((select public.eh_admin()));

-- Quando uma linha da planilha é apagada, a configuração dela fica guardada (a última retirada vale).
create function public.guardar_configuracao_exercicio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Se a conta inteira está sendo excluída, o aluno já não existe: não há o que guardar.
  if not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;
  insert into public.configuracoes_exercicio (user_id, exercicio, series, repeticoes, rir, descanso)
  values (old.user_id, old.exercicio, old.series, old.repeticoes, old.rir, old.descanso)
  on conflict (user_id, exercicio) do update
    set series = excluded.series,
        repeticoes = excluded.repeticoes,
        rir = excluded.rir,
        descanso = excluded.descanso,
        guardado_em = now();
  return old;
end;
$$;

revoke all on function public.guardar_configuracao_exercicio() from public, anon, authenticated;

create trigger guardar_configuracao_ao_tirar
after delete on public.plano_exercicios
for each row execute function public.guardar_configuracao_exercicio();
