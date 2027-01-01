-- ============================================================================
-- Previsión: historial de stock del SADE (una fila por medicamento e informe)
--
-- Se aplica ANTES de publicar la Previsión nueva. No modifica ninguna tabla existente.
--   * Serie aparte de `inventarios`: el SADE puede tener descuadre y nunca sustituye
--     al recuento físico.
--   * Solo cifras por Código V. Ni el archivo ni ningún dato de paciente.
--   * Mismas garantías que el resto: RLS, sin DELETE, auditoría y Realtime.
-- ============================================================================
create table public.stock_sade (
  id               text primary key,          -- sale del contenido: repetir un informe no duplica
  codigo_v         text not null check (codigo_v ~ '^[A-Z][0-9]{5}$'),
  stock            numeric not null,           -- «Cantidad Final Dispensador»; puede ser negativa (E08)
  fecha            timestamptz not null,       -- último movimiento del informe
  fecha_mov        timestamptz,                -- último movimiento de este medicamento
  desde            timestamptz,                -- primer movimiento del informe
  consumo_semanal  numeric check (consumo_semanal >= 0), -- null si el informe cubre < 4 semanas
  origen           text not null default 'historico' check (origen in ('historico', 'stock')),
  fecha_carga      timestamptz,
  extra            jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
comment on table public.stock_sade is 'Stock por Código V según los informes del SADE. Estimación, no recuento.';
create index stock_sade_codigo_fecha_idx on public.stock_sade (codigo_v, fecha);

create trigger stock_sade_updated_at before update on public.stock_sade
  for each row execute function public.tocar_updated_at();
create trigger stock_sade_auditoria after insert or update or delete on public.stock_sade
  for each row execute function auditoria.registrar();

alter table public.stock_sade enable row level security;
alter table public.stock_sade force row level security;
grant select, insert on public.stock_sade to anon, authenticated;
revoke delete, truncate on public.stock_sade from anon, authenticated;
create policy stock_sade_leer on public.stock_sade for select to anon, authenticated using (true);
create policy stock_sade_crear on public.stock_sade for insert to anon, authenticated with check (true);
-- Sin política de UPDATE ni de DELETE: una foto es un dato histórico y no se corrige.

alter publication supabase_realtime add table public.stock_sade;
