import { apiGet, apiGetBlob, apiGetVersioned, apiPatch, apiPost, apiPostFormData, apiWrite } from "../../../../lib/api.ts";
import type { IdentityDocumentKind, IdentityImportResult } from "../../domain/entities/identity-import.ts";
import type {
  Agreement,
  CompensationAssignment,
  CompensationItem,
  Contract,
  ContractInput,
  CustomFieldDefinition,
  CustomValue,
  ImportResult,
  ManagerLink,
  Person,
  VersionedPerson,
  PositionDetail,
} from "../../domain/entities/people.ts";
import type { PeopleApiPort } from "../../domain/ports/out/people-api.port.ts";
import { combineIdentityFiles } from "./identity-files.combiner.ts";

const P = "/api/novo-rh/people";
const C = "/api/novo-rh/catalog";

export class HttpPeopleApiAdapter implements PeopleApiPort {
  readIdentityDocuments(files: File[]) {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    return apiPostFormData<IdentityImportResult>("/api/novo-rh/identity-documents/read", form);
  }
  async attachIdentityDocument(id: string, input: { files: File[]; kind: IdentityDocumentKind; expiresAt: string | null }) {
    // Mesmo endpoint do separador Documentos da ficha; a identificação conta para o requisito obrigatório.
    const form = new FormData();
    form.append("file", await combineIdentityFiles(input.files, input.kind));
    form.append("category", input.kind);
    form.append("mandatory", "true");
    form.append("origin", "rh");
    if (input.expiresAt) form.append("expiresAt", input.expiresAt);
    await apiPostFormData<unknown>(`${P}/${id}/documents`, form);
  }
  list(filter: { status?: "active" | "inactive" | "all"; q?: string }) {
    const q = new URLSearchParams();
    if (filter.status) q.set("status", filter.status);
    if (filter.q) q.set("q", filter.q);
    return apiGet<Person[]>(`${P}?${q.toString()}`);
  }
  async get(id: string): Promise<VersionedPerson> {
    const { data, etag } = await apiGetVersioned<Person>(`${P}/${id}`);
    return { person: data, etag };
  }
  async create(input: Partial<Person>) {
    return (await apiWrite<Person>(P, { body: input })).data;
  }
  async update(id: string, etag: string | null, input: Partial<Person> & { reason?: string }) {
    const { data, etag: next } = await apiWrite<Person>(`${P}/${id}`, { method: "PATCH", body: input, ifMatch: etag });
    return { person: data, etag: next };
  }
  async deactivate(id: string, etag: string | null, reason: string) {
    const { data, etag: next } = await apiWrite<Person>(`${P}/${id}/deactivate`, { body: { reason }, ifMatch: etag });
    return { person: data, etag: next };
  }
  async reactivate(id: string, etag: string | null, reason: string) {
    const { data, etag: next } = await apiWrite<Person>(`${P}/${id}/reactivate`, { body: { reason }, ifMatch: etag });
    return { person: data, etag: next };
  }
  async setKioskPin(id: string, pin: string) {
    await apiWrite(`${P}/${id}/kiosk-pin`, { method: "PUT", body: { pin } });
  }
  async transfer(input: { employeeId: string; locationId: string; effectiveDate: string; reason: string }) {
    await apiWrite("/api/novo-rh/structure/transfers", { body: input });
  }
  exportCsv() {
    return apiGetBlob(`${P}/export.csv`);
  }
  async importCsv(csv: string, dryRun: boolean) {
    return (await apiWrite<ImportResult>(`${P}/import`, { body: { csv, dryRun } })).data;
  }

  listContracts(id: string) {
    return apiGet<Contract[]>(`${P}/${id}/contracts`);
  }
  async createContract(id: string, input: ContractInput) {
    return (await apiWrite<Contract>(`${P}/${id}/contracts`, { body: input })).data;
  }
  async cancelContract(id: string, contract: Contract, reason: string) {
    return (await apiWrite<Contract>(`${P}/${id}/contracts/${contract.id}/cancel`, { body: { reason }, ifMatch: contract.etag })).data;
  }

  listManagers(id: string) {
    return apiGet<ManagerLink[]>(`${P}/${id}/managers`);
  }
  async addManager(id: string, input: Omit<ManagerLink, "id" | "employeeId">) {
    return (await apiWrite<ManagerLink>(`${P}/${id}/managers`, { body: input })).data;
  }
  async endManager(id: string, linkId: string, validTo: string) {
    return (await apiWrite<ManagerLink>(`${P}/${id}/managers/${linkId}/end`, { body: { validTo } })).data;
  }

  orgChart(date: string) {
    return apiGet<{ employeeId: string; managerEmployeeId: string; linkId: string; validFrom: string }[]>(`/api/novo-rh/org-chart?date=${encodeURIComponent(date)}`);
  }
  async setDirectManagers(id: string, managerEmployeeIds: string[], validFrom: string) {
    return (await apiWrite<ManagerLink[]>(`${P}/${id}/direct-manager`, { method: "PUT", body: { managerEmployeeIds, validFrom } })).data;
  }

  listCompensations(id: string) {
    return apiGet<CompensationAssignment[]>(`${P}/${id}/compensations`);
  }
  async assignCompensation(id: string, input: { itemId: string; amount: number | null; validFrom: string; validTo: string | null }) {
    return (await apiWrite<CompensationAssignment>(`${P}/${id}/compensations`, { body: input })).data;
  }
  async endCompensation(id: string, assignmentId: string, validTo: string) {
    return (await apiWrite<CompensationAssignment>(`${P}/${id}/compensations/${assignmentId}/end`, { body: { validTo } })).data;
  }

  getCustomValues(id: string) {
    return apiGet<CustomValue[]>(`${P}/${id}/custom-fields`);
  }
  async setCustomValues(id: string, values: Record<string, string | null>) {
    return (await apiWrite<CustomValue[]>(`${P}/${id}/custom-fields`, { method: "PUT", body: { values } })).data;
  }

  listPositions() {
    return apiGet<{ id: string; name: string }[]>("/api/novo-rh/catalog/positions");
  }
  // Gestão de cargos (`company.positions`): os handlers de sempre em /api/novo-rh/positions (respeita o modo Demonstração).
  listPositionDetails() {
    return apiGet<PositionDetail[]>("/api/novo-rh/positions");
  }
  createPosition(input: { name: string; description: string | null }) {
    return apiPost<PositionDetail>("/api/novo-rh/positions", input);
  }
  updatePosition(id: string, input: { name?: string; description?: string | null }) {
    return apiPatch<PositionDetail>(`/api/novo-rh/positions/${encodeURIComponent(id)}`, input);
  }
  setPositionActive(id: string, active: boolean) {
    return apiPatch<PositionDetail>(`/api/novo-rh/positions/${encodeURIComponent(id)}/active`, { active });
  }
  listAgreements() {
    return apiGet<Agreement[]>(`${C}/agreements`);
  }
  async createAgreement(input: { name: string; code: string | null }) {
    return (await apiWrite<Agreement>(`${C}/agreements`, { body: input })).data;
  }
  async archiveAgreement(id: string) {
    await apiWrite(`${C}/agreements/${id}/archive`, {});
  }
  listCompensationItems() {
    return apiGet<CompensationItem[]>(`${C}/compensation-items`);
  }
  async createCompensationItem(input: Omit<CompensationItem, "id" | "active">) {
    return (await apiWrite<CompensationItem>(`${C}/compensation-items`, { body: input })).data;
  }
  async deactivateCompensationItem(id: string) {
    await apiWrite(`${C}/compensation-items/${id}/deactivate`, {});
  }
  listCustomFields() {
    return apiGet<CustomFieldDefinition[]>(`${C}/custom-fields`);
  }
  async createCustomField(input: Omit<CustomFieldDefinition, "id" | "archived">) {
    return (await apiWrite<CustomFieldDefinition>(`${C}/custom-fields`, { body: input })).data;
  }
  async archiveCustomField(id: string) {
    await apiWrite(`${C}/custom-fields/${id}/archive`, {});
  }
}
