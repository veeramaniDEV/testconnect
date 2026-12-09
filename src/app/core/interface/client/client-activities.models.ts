export interface ClientProcess { compiledId: number; clientId: number; psid: number | null; process: string; active: number; }

export interface ClientSubprocess { compiledId: number; clientId: number; parentId: number; subProcess: string; active: number; }

export interface ProcessMaster { id: number; processName: string; }

export interface FrequencyMaster { miscellaneousId: number; masterName: string; isActive: boolean; }

export interface ActivityRecord {
  aid: number; clientId: number; clientName: string | null;
  processId: number; processName: string | null;
  subProcessId: number; subProcessName: string | null;
  activityName: string; active: number;
  frequency: string | null; description: string | null;
  effDate: string | null; termDate: string | null;
  slaTat: string | null; slaAccuracy: number | null;
  isStdTime: number | null; stdTime: string | null;
  fte: string | null; bulkTime: number | null; auditBilling: number | null;
  clientSpocOne: string | null; clientSpocTwo: string | null; clientSpocThree: string | null;
  addedById?: number | null; addedDate?: string | null;
  updatedById?: number | null; updatedDate?: string | null;
}

export interface ActivityRow extends ActivityRecord {
  id: number; process: string; subprocess: string;
  effectiveDate: string | null; createdBy: string | number | null;
  createdDate: string | null;
}

export interface SubprocessRecord {
  compiledId: number;
  clientId: number;
  parentId: number;
  subProcess: string;
  active: number;
  effDate: string | null;
  termDate?: string | null;
}