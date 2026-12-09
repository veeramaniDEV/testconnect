// CAPA DTOs and lookup models. Confirm lookup response field names against the actual APIs.
export interface CapaOption<T extends string | number = string | number> {
  label: string;
  value: T;
  id?: number;
  psid?: number;
}

export interface CapaProcessDto {
  compiledId: number;
  clientId: number;
  psid: number;
  process: string;
  active: number;
}

export interface CapaSaveRequest {
  capaId: number;
  referenceId: number | null;
  issueType: string;
  errorCategory: string;
  errorSubCategory: string;
  noOfErrors: number;
  clientId: number;
  clientName: string;
  processId: number | null;
  processName: string | null;
  subProcessId: number | null;
  subProcessName: string | null;
  activityId: number | null;
  activityName: string | null;
  taskType: string | null;
  issueDate: string;
  issueDescription: string | null;
  rootCause: string | null;
  correctiveAction: string | null;
  preventiveAction: string | null;
  comments: string | null;
  criticality: string;
  frequencyOfIssue: string | null;
  reportedBy: string;
  processorId: number;
  processorName: string | null;
  issueCorrectedDate: string | null;
  employeesAffected: number | null;
  status: string;
}

export interface CapaDetail extends Partial<CapaSaveRequest> {
  capaId: number;
  referenceID?: number | null;
  createdByName?: string;
  errorId?: number;
  errorSubId?: number;
}

export interface CapaRecord {
  capaId: number;
  [key: string]: unknown;
}

export interface ApiResult<T> {
  success?: boolean;
  message?: string;
  data?: T;
  statusCode?: number;
}

export interface ProfileDetails {
  first_Name?: string | null;
  last_Name?: string | null;
}
