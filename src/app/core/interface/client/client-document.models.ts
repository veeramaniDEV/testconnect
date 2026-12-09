type DocumentCategorys = 'SOW' | 'MSA' | 'OTHER';

export interface ClientDocumentRecord {
  id: number;
  category: DocumentCategorys;
  clientId: number;
  clientName: string;
  processName: string;
  fileName: string;
  file?: File;
  fte: number | null;
  hourlyRate: number | null;
  flatFee: number | null;
  createdBy: string;
  createdDate: string;
}
export interface DocumentApiRecord {
  msaId?: number;
  odsId?: number;
  otherDocId?: number;
  clientId?: number;
  clientName?: string | null;
  msaName?: string | null;
  odsName?: string | null;
  otherDocName?: string | null;
  fileName?: string | null;
  originalFileName?: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  userName?: string | null;
  createdDate?: string | null;
  otherDocsName?: string | null;
}
export interface DocumentRow {
  id: number;
  clientName: string;
  fileName: string;
  createdBy: string;
  createdDate: string;
}

// ----------------------- SOW API MODELS -----------------------
export interface SowProcess {
  compiledId: number;
  process: string;
  active: number;
}
export interface SowRecord {
  sowId: number;
  clientId: number;
  processId?: number;
  processIdCompiled?: number;
  processName?: string | null;
  process?: string | null;
  fileName?: string | null;
  sowName?: string | null;
  fte?: string | number | null;
  hrly?: string | number | null;
  flatFee?: string | number | null;
  createdBy?: string | null;
  createdByName?: string | null;
  userName?: string | null;
  createdDate?: string | null;
}
export interface SowSaveResult {
  sowIds?: number[];
  isCreated?: boolean;
  sowId?: number;
}
export interface SowRow {
  id: number;
  clientId: number;
  clientName: string;
  processId: number;
  processName: string;
  fileName: string;
  fte: string | null;
  hourlyRate: string | null;
  flatFee: string | null;
  createdByName: string | null;
  createdDate: string;
}

// ----------------------- SOP API MODELS -----------------------
export interface SopOption {
  label: string;
  value: number;
}
export interface SopProcess {
  compiledId: number;
  process: string;
  active: number;
}
export interface SopSubprocess {
  compiledId: number;
  parentId: number;
  subProcess: string;
  active: number;
}
export interface SopActivity {
  aid: number;
  processId: number;
  subProcessId: number;
  activityName: string;
  active: number;
}
export interface SopDocument {
  id: number;
  clientName: string;
  processName: string;
  subprocessName: string;
  activityName: string;
  fileName: string;
  uploadedBy: string | null;
  uploadedDate: string;
}
export interface SopServerRecord {
  sopId?: number;
  id?: number;
  clientId?: number;
  clientName?: string | null;
  processName?: string | null;
  subProcessName?: string | null;
  activityName?: string | null;
  sopName?: string | null;
  fileName?: string | null;
  uploadedBy?: string | null;
  createdByName?: string | null;
  userName?: string | null;
  uploadedDate?: string | null;
  createdDate?: string | null;
}