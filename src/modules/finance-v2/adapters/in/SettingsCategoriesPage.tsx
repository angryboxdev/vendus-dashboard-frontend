import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, FIELD, IconButton, LABEL, SlideSwitch } from "../../../../components/ui/index.ts";
import { CatalogValidationError, type CategoryCatalog, type CategoryGroupDraft, type Subcategory, type SubcategoryDraft, type VatDeductibility } from "../../domain/entities/category-catalog.ts";
import { removalOutcome, vatLabel } from "../../domain/services/category-rules.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { GLASS_CARD } from "./glass.ts";
import { SettingsSectionTitle } from "./settings-parts.tsx";
import { useCategoryCatalog } from "./use-category-catalog.ts";
import { useFinanceData } from "./use-finance-data.ts";

type Editing = { kind: "group"; draft: CategoryGroupDraft } | { kind: "sub"; draft: SubcategoryDraft } | null;

const chip = "rounded-full px-2 py-0.5 text-xs font-medium";
/** Célula da grelha; `col` = coluna seguinte, com a linha vertical clarinha à esquerda. */
const cell = "px-4 py-2.5";
const col = "sm:border-l sm:border-line-subtle";

/**
 * Configurações › Categorias (Q25): Categoria → Subcategoria e as regras de cada uma (IVA dedutível,
 * linha da DRE, entra no Stock). O ponto de partida é o modelo do ramo (ADR-0046).
 */
export function SettingsCategoriesPage() {
  const catalog = useCategoryCatalog();
  const { settings } = useFinanceData();
  const mod = useFinanceV2Module();
  const [editing, setEditing] = useState<Editing>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!catalog) return null;
  const stockOn = !!settings?.stockModuleActive;
  // Colunas fixas, iguais em todos os cartões (alinhamento vertical entre categorias).
  const grid = `grid grid-cols-1 sm:items-stretch ${stockOn ? "sm:grid-cols-[minmax(0,1fr)_200px_160px_120px_160px]" : "sm:grid-cols-[minmax(0,1fr)_200px_120px_160px]"}`;

  const newGroup = () => setEditing({ kind: "group", draft: { id: null, name: "", dreLine: catalog.dreLines[0] ?? "" } });
  const newSub = (groupId: string) => setEditing({ kind: "sub", draft: { id: null, groupId, name: "", vat: { kind: "full" }, stockByDefault: false, active: true } });

  const remove = async (sub: Subcategory) => {
    const outcome = await mod.removeSubcategory.execute(sub.id);
    setNotice(outcome === "deleted" ? `«${sub.name}» foi apagada.` : `«${sub.name}» foi desativada: está em faturas, por isso não se apaga. As faturas antigas mantêm-na.`);
  };
  const reactivate = (sub: Subcategory) => void mod.saveSubcategory.execute({ ...sub, active: true });

  return (
    <>
      <SettingsSectionTitle
        title="Categorias"
        description="Classificam os gastos das faturas. Cada subcategoria diz quanto do IVA é dedutível e se entra no stock; cada categoria, onde aparece na DRE."
        actions={
          <Button variant="primary" onClick={newGroup}>
            <Plus className="h-4 w-4" aria-hidden /> Nova categoria
          </Button>
        }
      />
      <p className="text-xs text-ink-muted">
        Ponto de partida: modelo <span className="font-medium text-ink-secondary">{catalog.modelName}</span>. Pode ajustar à vontade.
      </p>
      {notice && (
        <p role="status" className="rounded-2xl bg-brand-50 px-4 py-2 text-sm text-navy-900">
          {notice}
        </p>
      )}

      {catalog.groups.map((g) => {
        const subs = catalog.subcategories.filter((s) => s.groupId === g.id);
        return (
          <section key={g.id} className={`${GLASS_CARD} overflow-hidden`} aria-label={g.name}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle px-4 py-3 sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-navy-900">{g.name}</h3>
                <span className={`${chip} bg-navy-900/5 text-ink-secondary`}>DRE · {g.dreLine}</span>
              </div>
              <div className="flex items-center gap-1">
                <IconButton size="sm" label={`Editar categoria ${g.name}`} onClick={() => setEditing({ kind: "group", draft: { ...g } })}>
                  <Pencil className="h-4 w-4" aria-hidden />
                </IconButton>
                <Button size="sm" variant="secondary" onClick={() => newSub(g.id)}>
                  <Plus className="h-4 w-4" aria-hidden /> Subcategoria
                </Button>
              </div>
            </header>
            {subs.length === 0 ? (
              <p className="px-4 py-3 text-sm text-ink-muted sm:px-5">Sem subcategorias.</p>
            ) : (
              <div role="table" aria-label={`Subcategorias de ${g.name}`}>
                <div role="row" className={`${grid} border-b border-line-subtle text-[11px] font-medium uppercase tracking-wide text-ink-muted`}>
                  <span role="columnheader" className={`${cell} sm:pl-5`}>Subcategoria</span>
                  <span role="columnheader" className={`${cell} ${col}`}>IVA</span>
                  {stockOn && <span role="columnheader" className={`${cell} ${col}`}>Stock</span>}
                  <span role="columnheader" className={`${cell} ${col}`}>Uso</span>
                  <span role="columnheader" className={`${cell} ${col} sm:pr-5`}><span className="sr-only">Ações</span></span>
                </div>
                {subs.map((s) => {
                  const used = catalog.usage[s.id] ?? 0;
                  return (
                    <div role="row" key={s.id} className={`${grid} border-b border-line-subtle last:border-b-0 ${s.active ? "" : "opacity-60"}`}>
                      <span role="cell" className={`${cell} flex items-center gap-2 sm:pl-5`}>
                        <span className="truncate text-sm text-navy-900">{s.name}</span>
                        {!s.active && <span className={`${chip} shrink-0 bg-navy-900/5 text-ink-secondary`}>Desativada</span>}
                      </span>
                      <span role="cell" className={`${cell} ${col} flex items-center`}>
                        <span className={`${chip} ${s.vat.kind === "full" ? "bg-emerald-50 text-emerald-700" : s.vat.kind === "none" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>{vatLabel(s.vat)}</span>
                      </span>
                      {stockOn && (
                        <span role="cell" className={`${cell} ${col} flex items-center`}>
                          {s.stockByDefault ? <span className={`${chip} bg-brand-50 text-brand-600`}>Entra no stock</span> : <span className="text-sm text-ink-muted">—</span>}
                        </span>
                      )}
                      <span role="cell" className={`${cell} ${col} flex items-center text-xs text-ink-muted`}>
                        {used === 0 ? "Sem faturas" : used === 1 ? "1 fatura" : `${used} faturas`}
                      </span>
                      <span role="cell" className={`${cell} ${col} flex items-center justify-end gap-2 sm:pr-5`}>
                        <IconButton size="sm" label={`Editar ${s.name}`} onClick={() => setEditing({ kind: "sub", draft: { ...s } })}>
                          <Pencil className="h-4 w-4" aria-hidden />
                        </IconButton>
                        {s.active ? (
                          <Button size="sm" variant="tertiary" className="w-20 justify-center" onClick={() => void remove(s)}>
                            {removalOutcome(s.id, catalog) === "delete" ? "Apagar" : "Desativar"}
                          </Button>
                        ) : (
                          <Button size="sm" variant="tertiary" className="w-20 justify-center" onClick={() => reactivate(s)}>
                            Reativar
                          </Button>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {editing?.kind === "group" && <GroupDialog catalog={catalog} initial={editing.draft} onClose={() => setEditing(null)} />}
      {editing?.kind === "sub" && <SubcategoryDialog catalog={catalog} initial={editing.draft} stockOn={stockOn} onClose={() => setEditing(null)} />}
    </>
  );
}

function Problems({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul role="alert" className="mt-3 space-y-0.5 text-sm text-red-700">
      {items.map((p) => (
        <li key={p}>{p}</li>
      ))}
    </ul>
  );
}

/** Corre a gravação e mostra as razões da recusa do domínio. */
function useSave(onClose: () => void) {
  const [problems, setProblems] = useState<string[]>([]);
  const run = async (save: () => Promise<unknown>) => {
    try {
      await save();
      onClose();
    } catch (e) {
      if (e instanceof CatalogValidationError) setProblems(e.reasons);
      else throw e;
    }
  };
  return { problems, run };
}

function GroupDialog({ catalog, initial, onClose }: { catalog: CategoryCatalog; initial: CategoryGroupDraft; onClose: () => void }) {
  const mod = useFinanceV2Module();
  const [draft, setDraft] = useState(initial);
  const { problems, run } = useSave(onClose);
  return (
    <Dialog
      open
      title={initial.id ? "Editar categoria" : "Nova categoria"}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void run(() => mod.saveCategoryGroup.execute(draft))}>Guardar</Button>
        </>
      }
    >
      <label className={LABEL} htmlFor="grp-name">Nome</label>
      <input id="grp-name" className={`${FIELD} w-full`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
      <label className={`${LABEL} mt-3`} htmlFor="grp-dre">Linha da DRE</label>
      <select id="grp-dre" className={`${FIELD} w-full`} value={draft.dreLine} onChange={(e) => setDraft({ ...draft, dreLine: e.target.value })}>
        {catalog.dreLines.map((l) => (
          <option key={l} value={l}>{l}</option>
        ))}
      </select>
      <Problems items={problems} />
    </Dialog>
  );
}

type VatKind = VatDeductibility["kind"];

function SubcategoryDialog({ catalog, initial, stockOn, onClose }: { catalog: CategoryCatalog; initial: SubcategoryDraft; stockOn: boolean; onClose: () => void }) {
  const mod = useFinanceV2Module();
  const [draft, setDraft] = useState(initial);
  const [percent, setPercent] = useState(initial.vat.kind === "partial" ? String(initial.vat.percent) : "50");
  const { problems, run } = useSave(onClose);
  const setKind = (kind: VatKind) => setDraft({ ...draft, vat: kind === "partial" ? { kind, percent: Number(percent) } : { kind } });
  return (
    <Dialog
      open
      title={initial.id ? "Editar subcategoria" : "Nova subcategoria"}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void run(() => mod.saveSubcategory.execute(draft))}>Guardar</Button>
        </>
      }
    >
      <label className={LABEL} htmlFor="sub-group">Categoria</label>
      <select id="sub-group" className={`${FIELD} w-full`} value={draft.groupId} onChange={(e) => setDraft({ ...draft, groupId: e.target.value })}>
        {catalog.groups.map((g) => (
          <option key={g.id} value={g.id}>{g.name}</option>
        ))}
      </select>
      <label className={`${LABEL} mt-3`} htmlFor="sub-name">Nome</label>
      <input id="sub-name" className={`${FIELD} w-full`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />

      <p className={`${LABEL} mt-3`}>IVA</p>
      <SlideSwitch<VatKind>
        label="IVA dedutível"
        itemWidthClass="w-28"
        value={draft.vat.kind}
        onChange={setKind}
        options={[
          { key: "full", label: "Dedutível" },
          { key: "partial", label: "Parcial" },
          { key: "none", label: "Não dedutível" },
        ]}
      />
      {draft.vat.kind === "partial" && (
        <div className="mt-2 flex items-center gap-2">
          <label className="text-sm text-ink-secondary" htmlFor="sub-pct">Dedutível</label>
          <input
            id="sub-pct"
            inputMode="numeric"
            className={`${FIELD} w-20 text-right`}
            value={percent}
            onChange={(e) => {
              setPercent(e.target.value);
              setDraft({ ...draft, vat: { kind: "partial", percent: Number(e.target.value.replace(",", ".")) } });
            }}
          />
          <span className="text-sm text-ink-secondary">%</span>
        </div>
      )}
      <p className="mt-1 text-xs text-ink-muted">Confirme com o seu contabilista a regra de IVA de cada gasto.</p>

      {stockOn && (
        <label className="mt-3 flex items-center gap-2 text-sm text-navy-900">
          <input type="checkbox" checked={draft.stockByDefault} onChange={(e) => setDraft({ ...draft, stockByDefault: e.target.checked })} />
          Sugerir «Isto entra no stock» nas faturas desta subcategoria
        </label>
      )}
      <Problems items={problems} />
    </Dialog>
  );
}
