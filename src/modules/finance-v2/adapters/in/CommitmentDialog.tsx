import { useState } from "react";
import { Button, Dialog, FIELD, LABEL } from "../../../../components/ui/index.ts";
import type { Category, Supplier } from "../../domain/entities/invoice.ts";
import { PayablesValidationError } from "../../domain/entities/obligation.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { parseEuro } from "./format.ts";

const OTHER = "__outro__";

/** «Novo compromisso» (Q14): a quem, valor, vencimento, categoria; documento opcional. */
export function CommitmentDialog({ suppliers, categories, onClose }: { suppliers: Supplier[]; categories: Category[]; onClose: () => void }) {
  const mod = useFinanceV2Module();
  const [supplier, setSupplier] = useState<string>(OTHER);
  const [payee, setPayee] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [documentName, setDocumentName] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);

  const submit = async () => {
    try {
      await mod.createCommitment.execute({
        supplierId: supplier === OTHER ? null : supplier,
        payeeName: supplier === OTHER ? payee : "",
        amountCents: parseEuro(amount) ?? 0,
        dueDate: dueDate || null,
        categoryId: categoryId || null,
        documentName,
      });
      onClose();
    } catch (e) {
      if (e instanceof PayablesValidationError) setProblems(e.reasons);
      else throw e;
    }
  };

  return (
    <Dialog
      open
      title="Novo compromisso"
      description="Algo a pagar sem fatura nem recorrência (caução, multa, adiantamento). Quando chegar a fatura, associa-se."
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void submit()}>Guardar</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor="cmt-sup">A quem</label>
          <select id="cmt-sup" className={`${FIELD} w-full`} value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value={OTHER}>Outra entidade (escrever)</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          {supplier === OTHER && (
            <input aria-label="Nome da entidade" placeholder="Ex.: Autoridade Tributária, senhorio" className={`${FIELD} mt-2 w-full`} value={payee} onChange={(e) => setPayee(e.target.value)} />
          )}
        </div>
        <div>
          <label className={LABEL} htmlFor="cmt-amount">Valor (€)</label>
          <input id="cmt-amount" inputMode="decimal" className={`${FIELD} w-full text-right tabular-nums`} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <div>
          <label className={LABEL} htmlFor="cmt-due">Vencimento</label>
          <input id="cmt-due" type="date" className={`${FIELD} w-full`} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor="cmt-cat">Categoria</label>
          <select id="cmt-cat" className={`${FIELD} w-full`} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Escolher…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.group} · {c.name}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={LABEL} htmlFor="cmt-doc">Documento (opcional)</label>
          <input id="cmt-doc" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block w-full text-sm text-ink-secondary" onChange={(e) => setDocumentName(e.target.files?.[0]?.name ?? null)} />
        </div>
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-0.5 text-sm text-red-700">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
