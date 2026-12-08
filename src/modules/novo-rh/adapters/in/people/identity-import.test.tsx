import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { IdentityImportResult, ReadIdentityDocument } from "../../../domain/entities/identity-import.ts";
import type { Person } from "../../../domain/entities/people.ts";
import { countryName } from "../../../domain/services/person-fields.service.ts";
import { fakeNovoRhModule } from "../../../fake-module.test-utils.ts";
import { NovoRhProvider, type NovoRhModule } from "../../../novo-rh.module.tsx";
import { PeopleListView } from "./PeopleListView.tsx";

const EMPTY = { firstName: null, lastName: null, documentNumber: null, birthDate: null, sex: null, nationality: null, expiryDate: null, nif: null, niss: null };
const doc = (o: Partial<ReadIdentityDocument>): ReadIdentityDocument => ({ fileIndex: 0, fileName: "doc.pdf", kind: "passaporte", fields: EMPTY, mrzVerified: false, warnings: [], ...o });

const RESULT: IdentityImportResult = {
  documents: [
    doc({ fileIndex: 0, fileName: "passaporte.pdf", kind: "passaporte", mrzVerified: true, fields: { ...EMPTY, firstName: "Ram", lastName: "Gurung", birthDate: "1995-03-02", sex: "M", nationality: "NP", documentNumber: "PA1234567", expiryDate: "2030-01-01" } }),
    doc({ fileIndex: 1, fileName: "titulo.pdf", kind: "titulo_residencia", fields: { ...EMPTY, birthDate: "1995-02-03", documentNumber: "Z1234567", expiryDate: "2027-05-01" }, warnings: ["Documento caducado desde 01/01/2020."] }),
  ],
  suggested: { firstName: "Ram", lastName: "Gurung", birthDate: "1995-03-02", gender: "M", nationality: "NP", idCardNumber: "Z1234567" },
  sources: {},
  conflicts: [
    {
      field: "birthDate",
      chosen: "1995-03-02",
      options: [
        { value: "1995-03-02", fileIndex: 0, kind: "passaporte" },
        { value: "1995-02-03", fileIndex: 1, kind: "titulo_residencia" },
      ],
    },
  ],
};

const PERSON = { id: "new1" } as Person;

function setup() {
  const m = fakeNovoRhModule({
    settings: { listLocations: vi.fn(async () => [{ id: "loc-1", label: "Loja Porto" }]), listEmployees: vi.fn(async () => []), listDefinitions: vi.fn(async () => []), effective: vi.fn(async () => []) } as unknown as NovoRhModule["settings"],
  });
  m.people.list = vi.fn(async () => []);
  m.people.readIdentityDocuments = vi.fn(async () => RESULT);
  m.people.create = vi.fn(async () => PERSON);
  m.people.createContract = vi.fn(async () => ({}) as never);
  render(
    <MemoryRouter initialEntries={["/hr/novo/pessoas"]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NovoRhProvider module={m} modeStore={{ load: () => "real", save: () => {} }}>
          <Routes>
            <Route path="/hr/novo/pessoas" element={<PeopleListView />} />
            <Route path="/hr/novo/pessoas/:id" element={<p>ficha</p>} />
          </Routes>
        </NovoRhProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  return m;
}

describe("Novo colaborador → Importar documento", () => {
  it("lê vários documentos, preenche a identificação, deixa resolver conflitos e guarda os ficheiros na ficha", async () => {
    const m = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Novo colaborador" }));
    const dialog = screen.getByRole("dialog");

    const passport = new File(["p"], "passaporte.pdf", { type: "application/pdf" });
    const permit = new File(["t"], "titulo.pdf", { type: "application/pdf" });
    await user.upload(within(dialog).getByLabelText("Escolher ficheiros"), [passport, permit]);

    expect(m.people.readIdentityDocuments).toHaveBeenCalledWith([passport, permit]);
    expect(await within(dialog).findByText("Título de Residência")).toBeInTheDocument();
    expect(within(dialog).getByText("Documento caducado desde 01/01/2020.")).toBeInTheDocument();
    expect(within(dialog).getByText("válido até 01/01/2030")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Nome/)).toHaveValue("Ram");
    expect(within(dialog).getByLabelText(/^Apelido/)).toHaveValue("Gurung");
    expect(within(dialog).getByLabelText(/^Documento de identificação/)).toHaveValue("Z1234567");
    expect(within(dialog).getByLabelText(/^Género/)).toHaveValue("Masculino");
    expect(within(dialog).getByLabelText(/^Nacionalidade/)).toHaveValue(countryName("NP"));
    expect(within(dialog).getByLabelText(/^Data de nascimento(?!:)/)).toHaveValue("1995-03-02");

    // Conflito: escolher a data do título.
    await user.selectOptions(within(dialog).getByLabelText(/os documentos não coincidem/), "1995-02-03");
    expect(within(dialog).getByLabelText(/^Data de nascimento(?!:)/)).toHaveValue("1995-02-03");

    // Passaporte sem NIF: o NIF continua obrigatório à mão.
    expect(within(dialog).getByRole("button", { name: "Seguinte" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText(/^NIF/), "123456789");
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));
    await user.type(within(dialog).getByLabelText(/^Data de admissão/), "2026-12-07");
    await user.selectOptions(within(dialog).getByLabelText(/^Centro/), "loc-1");
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));

    // Resumo: os dois ficheiros a guardar; desmarca o título.
    const save = within(dialog).getByRole("group", { name: "Guardar na ficha (Documentos)" });
    const boxes = within(save).getAllByRole("checkbox");
    expect(boxes).toHaveLength(2);
    await user.click(boxes[1]!);
    await user.click(within(dialog).getByRole("button", { name: "Criar colaborador" }));

    await vi.waitFor(() => expect(m.people.attachIdentityDocument).toHaveBeenCalledTimes(1));
    expect(m.people.create).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: "Ram", lastName: "Gurung", nif: "123456789", birthDate: "1995-02-03", gender: "Masculino", nationality: countryName("NP"), idCardNumber: "Z1234567" }),
    );
    expect(m.people.attachIdentityDocument).toHaveBeenCalledWith("new1", { files: [passport], kind: "passaporte", expiresAt: "2030-01-01" });
  });

  it("Título de Residência em duas fotos (frente e verso): um só documento guardado com as duas", async () => {
    const m = setup();
    m.people.readIdentityDocuments = vi.fn(async () => ({
      documents: [
        doc({ fileIndex: 0, fileName: "frente.jpeg", kind: "titulo_residencia", fields: { ...EMPTY, firstName: "André", lastName: "do Carmo", birthDate: "1994-06-08", sex: "M", nationality: "BR", documentNumber: "9X1234A56", expiryDate: "2029-03-15" } }),
        doc({ fileIndex: 1, fileName: "verso.jpeg", kind: "titulo_residencia", mrzVerified: true, fields: { ...EMPTY, nif: "123456789", niss: "12345678901", expiryDate: "2029-03-15" } }),
      ],
      suggested: { firstName: "André", lastName: "do Carmo", birthDate: "1994-06-08", gender: "M", nationality: "BR", idCardNumber: "9X1234A56", nif: "123456789", niss: "12345678901" },
      sources: {},
      conflicts: [],
    }));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Novo colaborador" }));
    const dialog = screen.getByRole("dialog");
    const front = new File(["f"], "frente.jpeg", { type: "image/jpeg" });
    const back = new File(["v"], "verso.jpeg", { type: "image/jpeg" });
    await user.upload(within(dialog).getByLabelText("Escolher ficheiros"), [front, back]);
    expect(await within(dialog).findByText("verso.jpeg")).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^NIF/)).toHaveValue("123456789");
    expect(within(dialog).getByLabelText(/^NISS/)).toHaveValue("12345678901");
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));
    await user.type(within(dialog).getByLabelText(/^Data de admissão/), "2026-12-07");
    await user.selectOptions(within(dialog).getByLabelText(/^Centro/), "loc-1");
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));
    await user.click(within(dialog).getByRole("button", { name: "Seguinte" }));
    const save = within(dialog).getByRole("group", { name: "Guardar na ficha (Documentos)" });
    expect(within(save).getAllByRole("checkbox")).toHaveLength(1);
    expect(within(save).getByText(/frente\.jpeg \+ verso\.jpeg/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Criar colaborador" }));
    await vi.waitFor(() => expect(m.people.attachIdentityDocument).toHaveBeenCalledWith("new1", { files: [front, back], kind: "titulo_residencia", expiresAt: "2029-03-15" }));
  });

  it("mais de 5 ficheiros: avisa e não envia", async () => {
    const m = setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Novo colaborador" }));
    const dialog = screen.getByRole("dialog");
    const files = Array.from({ length: 6 }, (_, i) => new File(["x"], `d${i}.pdf`, { type: "application/pdf" }));
    await user.upload(within(dialog).getByLabelText("Escolher ficheiros"), files);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("No máximo 5 documentos de cada vez.");
    expect(m.people.readIdentityDocuments).not.toHaveBeenCalled();
  });

  it("sem importar, o passo de identificação fica como antes", async () => {
    setup();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Novo colaborador" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByLabelText(/^Data de nascimento/)).not.toBeInTheDocument();
    expect(within(dialog).getByText("Importar documento")).toBeInTheDocument();
  });
});
