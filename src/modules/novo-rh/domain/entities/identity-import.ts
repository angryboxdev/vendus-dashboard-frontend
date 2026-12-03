/**
 * «Importar documento» no Novo colaborador — contrato com o backend
 * (`POST /api/novo-rh/identity-documents/read`, módulo identity-documents).
 * Os tipos são os slugs das categorias fixas de identificação do motor de
 * documentos, por isso o ficheiro pode ir direto para a ficha.
 */
export type IdentityDocumentKind = "cartao_cidadao" | "titulo_residencia" | "passaporte";

export interface IdentityFields {
  firstName: string | null;
  lastName: string | null;
  documentNumber: string | null;
  birthDate: string | null;
  sex: "M" | "F" | null;
  /** ISO 3166-1 alfa-2. */
  nationality: string | null;
  expiryDate: string | null;
  nif: string | null;
  niss: string | null;
}

export interface ReadIdentityDocument {
  fileIndex: number;
  fileName: string;
  kind: IdentityDocumentKind | null;
  fields: IdentityFields;
  mrzVerified: boolean;
  warnings: string[];
}

export type SuggestedField = "firstName" | "lastName" | "birthDate" | "gender" | "nationality" | "idCardNumber" | "nif" | "niss";

export interface FieldSource {
  value: string;
  fileIndex: number;
  kind: IdentityDocumentKind | null;
}

export interface FieldConflict {
  field: SuggestedField;
  chosen: string;
  options: FieldSource[];
}

export interface IdentityImportResult {
  documents: ReadIdentityDocument[];
  /** `gender` vem como M/F; `nationality` como código alfa-2. */
  suggested: Partial<Record<SuggestedField, string>>;
  sources: Partial<Record<SuggestedField, FieldSource>>;
  conflicts: FieldConflict[];
}

/** Um ficheiro importado a guardar na ficha depois de a criar. */
export interface IdentityAttachment {
  fileIndex: number;
  kind: IdentityDocumentKind;
  expiresAt: string | null;
  save: boolean;
}
